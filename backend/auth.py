#!/usr/bin/env python3
"""
PCCM 患者全周期生命旅程共创平台 — 认证、会话、邀请码与安全审计模块
特性：
  - 基于 Python 标准库 PBKDF2-HMAC-SHA256 加盐密码哈希（零额外第三方依赖）
  - 服务端 SQLite 会话表（支持 HttpOnly Cookie 与 Bearer Token，支持随时吊销）
  - 模拟短信验证码与 6 位患者家庭快捷口令（预留 SmsProvider 抽象，演示模式自动回显）
  - 亲属邀请码自助注册绑定患者关系，严格隔离本人与代填身份
  - 全链路安全审计日志（auth_audit_logs）
"""

from __future__ import annotations

import base64
import copy
import datetime as dt
import hashlib
import hmac
import json
import os
import secrets
from typing import Any, Optional

from fastapi import Header, HTTPException, Request, Response

from db import CompatConnection, DB_PATH, get_db_connection

COOKIE_NAME = "pccm_session"
_DEFAULT_SECURE = "1" if os.environ.get("VERCEL") else "0"
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", _DEFAULT_SECURE).strip().lower() in ("1", "true", "yes")
SESSION_SECRET = os.environ.get("SESSION_SECRET", "pccm-pku-humanities-2026-session-key")
STATELESS_SESSION_FALLBACK = bool(os.environ.get("VERCEL")) or os.environ.get("STATELESS_SESSION", "0").strip().lower() in ("1", "true", "yes")
PBKDF2_ITERATIONS = 120_000
DEMO_MODE = os.environ.get("DEMO_MODE", "1").strip().lower() not in ("0", "false", "no")


def now_iso() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def now_short() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def future_iso(minutes: int = 0, days: int = 0) -> str:
    target = dt.datetime.now() + dt.timedelta(minutes=minutes, days=days)
    return target.strftime("%Y-%m-%d %H:%M:%S")


def hash_password(plain: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(plain: str, stored: str) -> bool:
    try:
        scheme, iters_s, salt, digest_hex = stored.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), salt.encode("utf-8"), int(iters_s))
        return hmac.compare_digest(dk.hex(), digest_hex)
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class SmsProvider:
    """短信网关抽象基类，生产环境可替换为阿里云/腾讯云短信实现。"""

    def send_otp(self, target: str, code: str) -> dict[str, Any]:
        raise NotImplementedError


class LocalDemoSmsProvider(SmsProvider):
    """本地原型演示短信通道：不外发真实短信，仅在 DEMO_MODE 下回显验证码。"""

    def send_otp(self, target: str, code: str) -> dict[str, Any]:
        return {
            "provider": "local_demo_sms",
            "sent": True,
            "target": target,
            "demoCode": code if DEMO_MODE else None,
        }


sms_provider: SmsProvider = LocalDemoSmsProvider()


_AUTH_SCHEMA_READY = False


def _conn() -> CompatConnection:
    return get_db_connection()


def init_auth_db(force_reseed_demo: bool = False) -> None:
    global _AUTH_SCHEMA_READY
    if _AUTH_SCHEMA_READY and not force_reseed_demo:
        return
    conn = _conn()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS auth_users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            phone TEXT UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL,
            display_name TEXT NOT NULL,
            title_or_relation TEXT NOT NULL DEFAULT '',
            linked_entity_id TEXT NOT NULL DEFAULT '',
            linked_patient_id TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            must_change_password INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            last_login_at TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0,
            user_agent TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS auth_otp_codes (
            id TEXT PRIMARY KEY,
            purpose TEXT NOT NULL,
            target_key TEXT NOT NULL,
            code TEXT NOT NULL,
            user_id TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            used INTEGER NOT NULL DEFAULT 0,
            created_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS family_invites (
            code TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            relation_hint TEXT NOT NULL DEFAULT '家属',
            max_uses INTEGER NOT NULL DEFAULT 3,
            used_count INTEGER NOT NULL DEFAULT 0,
            expires_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS auth_audit_logs (
            id TEXT PRIMARY KEY,
            actor_user_id TEXT NOT NULL DEFAULT '',
            actor_name TEXT NOT NULL DEFAULT '',
            actor_role TEXT NOT NULL DEFAULT '',
            action TEXT NOT NULL,
            target TEXT NOT NULL DEFAULT '',
            detail TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        """
    )

    existing = conn.execute("SELECT COUNT(*) FROM auth_users").fetchone()[0]
    if existing == 0 or force_reseed_demo:
        _seed_default_accounts(conn, reset_existing=force_reseed_demo)

    conn.commit()
    conn.close()
    _AUTH_SCHEMA_READY = True


DEFAULT_SEED_USERS: list[dict[str, Any]] = [
    {
        "id": "u_dept_admin",
        "username": "dept_admin",
        "phone": "13800000001",
        "password": "Pccm@2026",
        "role": "department",
        "display_name": "陈主任",
        "title_or_relation": "呼吸与危重症医学科管理员",
        "linked_entity_id": "dept_admin",
        "linked_patient_id": "",
    },
    {
        "id": "u_nurse_zhang",
        "username": "nurse_zhang",
        "phone": "13800001001",
        "password": "Nurse@2026",
        "role": "nurse",
        "display_name": "张晓梅",
        "title_or_relation": "主管护师（ICU 责任护士）",
        "linked_entity_id": "nurse_zhang",
        "linked_patient_id": "",
    },
    {
        "id": "u_nurse_wang",
        "username": "nurse_wang",
        "phone": "13800001002",
        "password": "Nurse@2026",
        "role": "nurse",
        "display_name": "王思涵",
        "title_or_relation": "护师（普通病房责任护士）",
        "linked_entity_id": "nurse_wang",
        "linked_patient_id": "",
    },
    {
        "id": "u_nurse_lin",
        "username": "nurse_lin",
        "phone": "13800001003",
        "password": "Nurse@2026",
        "role": "nurse",
        "display_name": "林佳宁",
        "title_or_relation": "护师（轮班备班护士）",
        "linked_entity_id": "nurse_lin",
        "linked_patient_id": "",
    },
    {
        "id": "u_pat_D40826",
        "username": "D40826",
        "phone": "13900004082",
        "password": "123456",
        "role": "patient",
        "display_name": "陈建国（老陈）",
        "title_or_relation": "本人（住院号 D40826）",
        "linked_entity_id": "D40826",
        "linked_patient_id": "D40826",
    },
    {
        "id": "u_pat_D40912",
        "username": "D40912",
        "phone": "13900004091",
        "password": "123456",
        "role": "patient",
        "display_name": "郭艳华（郭奶奶）",
        "title_or_relation": "本人（住院号 D40912）",
        "linked_entity_id": "D40912",
        "linked_patient_id": "D40912",
    },
    {
        "id": "u_fam_daughter",
        "username": "fam_daughter",
        "phone": "13700002001",
        "password": "Family@2026",
        "role": "family",
        "display_name": "陈敏",
        "title_or_relation": "女儿",
        "linked_entity_id": "fam_daughter",
        "linked_patient_id": "D40826",
    },
    {
        "id": "u_fam_wife",
        "username": "fam_wife",
        "phone": "13700002002",
        "password": "Family@2026",
        "role": "family",
        "display_name": "王淑兰",
        "title_or_relation": "老伴",
        "linked_entity_id": "fam_wife",
        "linked_patient_id": "D40826",
    },
    {
        "id": "u_fam_soninlaw",
        "username": "fam_soninlaw",
        "phone": "13700002003",
        "password": "Family@2026",
        "role": "family",
        "display_name": "周明",
        "title_or_relation": "女婿",
        "linked_entity_id": "fam_soninlaw",
        "linked_patient_id": "D40826",
    },
    {
        "id": "u_guo_son",
        "username": "guo_son",
        "phone": "13700003001",
        "password": "Family@2026",
        "role": "family",
        "display_name": "郭长河",
        "title_or_relation": "儿子",
        "linked_entity_id": "guo_son",
        "linked_patient_id": "D40912",
    },
    {
        "id": "u_guo_dtr",
        "username": "guo_dtr",
        "phone": "13700003002",
        "password": "Family@2026",
        "role": "family",
        "display_name": "郭秀芬",
        "title_or_relation": "女儿",
        "linked_entity_id": "guo_dtr",
        "linked_patient_id": "D40912",
    },
]


def _seed_default_accounts(conn: CompatConnection, reset_existing: bool = False) -> None:
    ts = now_iso()
    if reset_existing:
        # 仅保留当前管理员会话，清理旧演示注册账号与过期验证码
        conn.execute("DELETE FROM auth_otp_codes")
        conn.execute("DELETE FROM family_invites")
        seed_ids = [u["id"] for u in DEFAULT_SEED_USERS]
        placeholders = ",".join("?" for _ in seed_ids)
        conn.execute(f"DELETE FROM auth_users WHERE id NOT IN ({placeholders})", seed_ids)

    for u in DEFAULT_SEED_USERS:
        exists = conn.execute("SELECT id FROM auth_users WHERE id = ?", (u["id"],)).fetchone()
        if exists and not reset_existing:
            continue
        pw_hash = hash_password(u["password"])
        if exists:
            conn.execute(
                """
                UPDATE auth_users
                SET username=?, phone=?, password_hash=?, role=?, display_name=?,
                    title_or_relation=?, linked_entity_id=?, linked_patient_id=?,
                    status='active', must_change_password=0
                WHERE id=?
                """,
                (
                    u["username"], u["phone"], pw_hash, u["role"], u["display_name"],
                    u["title_or_relation"], u["linked_entity_id"], u["linked_patient_id"], u["id"],
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO auth_users (
                    id, username, phone, password_hash, role, display_name,
                    title_or_relation, linked_entity_id, linked_patient_id,
                    status, must_change_password, created_at, last_login_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, '')
                """,
                (
                    u["id"], u["username"], u["phone"], pw_hash, u["role"], u["display_name"],
                    u["title_or_relation"], u["linked_entity_id"], u["linked_patient_id"], ts,
                ),
            )

    # 预置演示亲属邀请码（陈建国、郭艳华）
    invites = [
        ("PCCM-4082", "D40826", "陈建国（化名）", "家属", 5),
        ("PCCM-4091", "D40912", "郭艳华（化名）", "家属", 5),
    ]
    for code, pid, pname, rel, max_uses in invites:
        conn.execute(
            """
            INSERT INTO family_invites (
                code, patient_id, patient_name, relation_hint, max_uses, used_count,
                expires_at, status, created_by, created_at
            ) VALUES (?, ?, ?, ?, ?, 0, ?, 'active', '陈主任', ?)
            ON CONFLICT(code) DO UPDATE SET
                patient_id = excluded.patient_id,
                patient_name = excluded.patient_name,
                relation_hint = excluded.relation_hint,
                max_uses = excluded.max_uses,
                used_count = 0,
                expires_at = excluded.expires_at,
                status = 'active',
                created_by = excluded.created_by,
                created_at = excluded.created_at
            """,
            (code, pid, pname, rel, max_uses, future_iso(days=30), ts),
        )

    # 预置演示 6 位患者家庭快捷口令（供老年患者一键免输长密码）
    quick_codes = [
        ("qc_seed_D40826", "D40826", "886426", "u_pat_D40826"),
        ("qc_seed_D40912", "D40912", "884091", "u_pat_D40912"),
    ]
    for qid, target_key, code, uid in quick_codes:
        conn.execute(
            """
            INSERT INTO auth_otp_codes (
                id, purpose, target_key, code, user_id, expires_at, used, created_by, created_at
            ) VALUES (?, 'patient_quick_code', ?, ?, ?, ?, 0, '陈主任', ?)
            ON CONFLICT(id) DO UPDATE SET
                purpose = excluded.purpose,
                target_key = excluded.target_key,
                code = excluded.code,
                user_id = excluded.user_id,
                expires_at = excluded.expires_at,
                used = 0,
                created_by = excluded.created_by,
                created_at = excluded.created_at
            """,
            (qid, target_key, code, uid, future_iso(days=30), ts),
        )


def serialize_user(row: Any) -> dict[str, Any]:
    d = dict(row)
    return {
        "id": d["id"],
        "username": d["username"],
        "phone": d.get("phone") or "",
        "role": d["role"],
        "displayName": d["display_name"],
        "titleOrRelation": d.get("title_or_relation") or "",
        "linkedEntityId": d.get("linked_entity_id") or "",
        "linkedPatientId": d.get("linked_patient_id") or "",
        "status": d.get("status") or "active",
        "mustChangePassword": bool(d.get("must_change_password")),
        "createdAt": d.get("created_at") or "",
        "lastLoginAt": d.get("last_login_at") or "",
    }


def record_audit(
    action: str,
    actor: Optional[dict[str, Any]] = None,
    target: str = "",
    detail: str = "",
) -> None:
    conn = _conn()
    aid = f"aud_{secrets.token_hex(6)}"
    conn.execute(
        """
        INSERT INTO auth_audit_logs (id, actor_user_id, actor_name, actor_role, action, target, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            aid,
            actor["id"] if actor else "",
            actor["displayName"] if actor else "系统",
            actor["role"] if actor else "system",
            action,
            target,
            detail,
            now_iso(),
        ),
    )
    conn.commit()
    conn.close()


def _sign_stateless_token(user_id: str, expires: str) -> str:
    payload = {"u": user_id, "e": expires, "n": secrets.token_hex(8)}
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()[:32]
    return f"v2.{b64}.{sig}"


def _verify_stateless_token(raw_token: str) -> Optional[tuple[str, str]]:
    if not raw_token or not raw_token.startswith("v2."):
        return None
    parts = raw_token.split(".")
    if len(parts) != 3:
        return None
    _, b64, sig = parts
    expected = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()[:32]
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        pad = "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
        uid = str(payload.get("u") or "")
        exp = str(payload.get("e") or "")
        if not uid or not exp or exp < now_iso():
            return None
        return uid, exp
    except Exception:
        return None


def create_session(user_id: str, remember_days: int = 7, user_agent: str = "") -> tuple[str, str]:
    expires = future_iso(days=max(1, min(remember_days, 30)))
    raw_token = _sign_stateless_token(user_id, expires)
    t_hash = hash_token(raw_token)
    ts = now_iso()
    conn = _conn()
    conn.execute(
        """
        INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at, revoked, user_agent)
        VALUES (?, ?, ?, ?, 0, ?)
        """,
        (t_hash, user_id, ts, expires, user_agent[:180]),
    )
    conn.execute("UPDATE auth_users SET last_login_at = ? WHERE id = ?", (ts, user_id))
    conn.commit()
    conn.close()
    return raw_token, expires


def set_session_cookie(response: Response, raw_token: str, remember_days: int = 7) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/",
        max_age=max(1, min(remember_days, 30)) * 86400,
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path="/")


def extract_token_from_request(request: Request, authorization: Optional[str] = None) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        if tok:
            return tok
    cookie_tok = request.cookies.get(COOKIE_NAME)
    if cookie_tok:
        return cookie_tok.strip()
    return None


def get_user_by_token(raw_token: str) -> Optional[dict[str, Any]]:
    if not raw_token:
        return None
    t_hash = hash_token(raw_token)
    conn = _conn()
    row = conn.execute(
        """
        SELECT u.*, s.expires_at, s.revoked
        FROM auth_sessions s
        JOIN auth_users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (t_hash,),
    ).fetchone()
    if row:
        conn.close()
        if row["revoked"] or row["status"] != "active":
            return None
        if row["expires_at"] < now_iso():
            return None
        return serialize_user(row)

    # Serverless（如 Vercel）跨冷启动实例兜底：验证 HMAC 自包含令牌并匹配有效用户
    if STATELESS_SESSION_FALLBACK:
        verified = _verify_stateless_token(raw_token)
        if verified:
            uid, _ = verified
            urow = conn.execute("SELECT * FROM auth_users WHERE id = ?", (uid,)).fetchone()
            conn.close()
            if urow and urow["status"] == "active":
                return serialize_user(urow)
            return None

    conn.close()
    return None


def revoke_token(raw_token: str) -> None:
    if not raw_token:
        return
    conn = _conn()
    conn.execute("UPDATE auth_sessions SET revoked = 1 WHERE token_hash = ?", (hash_token(raw_token),))
    conn.commit()
    conn.close()


def revoke_all_user_sessions(user_id: str, keep_token: Optional[str] = None) -> None:
    conn = _conn()
    if keep_token:
        conn.execute(
            "UPDATE auth_sessions SET revoked = 1 WHERE user_id = ? AND token_hash != ?",
            (user_id, hash_token(keep_token)),
        )
    else:
        conn.execute("UPDATE auth_sessions SET revoked = 1 WHERE user_id = ?", (user_id,))
    conn.commit()
    conn.close()


def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    init_auth_db()
    token = extract_token_from_request(request, authorization)
    if not token:
        raise HTTPException(status_code=401, detail="请先登录账号后再访问该页面或接口")
    user = get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="登录状态已失效或账号已停用，请重新登录")
    return user


def require_role(user: dict[str, Any], allowed: tuple[str, ...], message: str = "当前账号无权执行该操作") -> None:
    if user["role"] not in allowed:
        raise HTTPException(status_code=403, detail=message)


def check_patient_access(user: dict[str, Any], patient: dict[str, Any], write: bool = False) -> None:
    role = user["role"]
    if role == "department":
        return
    if role == "nurse":
        if patient.get("assignedNurseId") != user["linkedEntityId"]:
            raise HTTPException(status_code=403, detail="仅可查看或操作本人当前负责的患者档案")
        return
    if role in ("patient", "family"):
        if patient.get("id") != user["linkedPatientId"]:
            raise HTTPException(status_code=403, detail="仅可访问与当前实名账号绑定的患者档案")
        return
    raise HTTPException(status_code=403, detail="无权访问该患者档案")


def _clean_node_copy(node: dict[str, Any]) -> dict[str, Any]:
    cp = copy.deepcopy(node)
    cp.pop("_publishedSnapshot", None)
    return cp


def ensure_node_review_fields(patient: dict[str, Any]) -> bool:
    """为患者每个旅程单元补齐独立的逐日审核状态字段，兼容历史数据。"""
    changed = False
    rs = patient.get("reviewState", {})
    default_status = rs.get("status", "published")
    if default_status not in ("draft", "nurse_reviewed", "published"):
        default_status = "published"
    changed_ids = set(rs.get("changedNodeIds", []))
    for node in patient.get("journeyNodes", []):
        if "reviewStatus" not in node:
            # 历史已有节点：若整体是 published，则全部为 published；否则仅在 changedNodeIds 中的处于草稿/初审态
            if default_status == "published":
                node["reviewStatus"] = "published"
            elif changed_ids and node.get("id") not in changed_ids:
                node["reviewStatus"] = "published"
            else:
                node["reviewStatus"] = default_status
            changed = True
        for k in ("nurseReviewedBy", "nurseReviewedAt", "deptApprovedBy", "deptApprovedAt", "rejectReason"):
            if k not in node:
                node[k] = ""
                changed = True
        if node.get("reviewStatus") == "published":
            if not node.get("deptApprovedBy") and rs.get("deptApprovedBy"):
                node["deptApprovedBy"] = rs.get("deptApprovedBy", "")
                node["deptApprovedAt"] = rs.get("deptApprovedAt", "")
            if not node.get("nurseReviewedBy") and rs.get("nurseReviewedBy"):
                node["nurseReviewedBy"] = rs.get("nurseReviewedBy", "")
                node["nurseReviewedAt"] = rs.get("nurseReviewedAt", "")
    return changed


def sync_patient_review_summary(patient: dict[str, Any]) -> None:
    """根据所有每日旅程单元的独立审核状态，自动同步患者的汇总 reviewState 计数。"""
    nodes = patient.get("journeyNodes", [])
    draft_ids = [n["id"] for n in nodes if n.get("reviewStatus", "published") == "draft"]
    nurse_ids = [n["id"] for n in nodes if n.get("reviewStatus", "published") == "nurse_reviewed"]
    pub_ids = [n["id"] for n in nodes if n.get("reviewStatus", "published") == "published"]

    rs = patient.setdefault("reviewState", {
        "status": "published",
        "version": 1,
        "lastUpdatedAt": "",
        "nurseReviewedBy": "",
        "nurseReviewedAt": "",
        "deptApprovedBy": "",
        "deptApprovedAt": "",
        "changedNodeIds": [],
        "rejectReason": "",
    })
    rs["draftCount"] = len(draft_ids)
    rs["nurseReviewedCount"] = len(nurse_ids)
    rs["publishedCount"] = len(pub_ids)
    rs["totalCount"] = len(nodes)
    rs["changedNodeIds"] = draft_ids + nurse_ids

    if len(draft_ids) == 0 and len(nurse_ids) == 0:
        rs["status"] = "published"
    elif len(draft_ids) > 0:
        rs["status"] = "draft"
    else:
        rs["status"] = "nurse_reviewed"


def snapshot_node_before_edit(node: dict[str, Any]) -> None:
    """修改某一个已终审投放的每日单元前，仅锁存该单元的已发布副本，不影响其他单元。"""
    if node.get("reviewStatus", "published") == "published" and "_publishedSnapshot" not in node:
        node["_publishedSnapshot"] = _clean_node_copy(node)


def ensure_published_snapshots(state: dict[str, Any]) -> None:
    """确保所有患者节点具备逐日单元级审核字段与汇总状态。"""
    for p in state.get("patients", []):
        ensure_node_review_fields(p)
        sync_patient_review_summary(p)


def snapshot_before_draft(patient: dict[str, Any]) -> None:
    """兼容旧调用，确保节点审核字段已就绪。"""
    ensure_node_review_fields(patient)


def filter_state_for_user(state: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    """按当前登录用户角色与数据权限在服务端严格裁剪返回数据（含逐日单元级投放隔离）。"""
    ensure_published_snapshots(state)
    role = user["role"]

    if role == "department":
        out = copy.deepcopy(state)
        for p in out["patients"]:
            p["journeyNodes"] = [_clean_node_copy(n) for n in p.get("journeyNodes", [])]
            p.pop("publishedJourneyNodes", None)
            p.pop("publishedNurseSummary", None)
            safe_fbs = []
            for fb in p.get("managementFeedbacks", []):
                fb_copy = copy.deepcopy(fb)
                if fb_copy.get("isAnonymous"):
                    fb_copy["authorName"] = "匿名患者" if fb_copy.get("authorType") == "patient" else "匿名亲属"
                    fb_copy.pop("authorUserId", None)
                safe_fbs.append(fb_copy)
            p["managementFeedbacks"] = safe_fbs
        return out

    if role == "nurse":
        my_nurse_id = user["linkedEntityId"]
        filtered_patients = []
        for p in state["patients"]:
            if p.get("assignedNurseId") == my_nurse_id:
                cp = copy.deepcopy(p)
                cp["journeyNodes"] = [_clean_node_copy(n) for n in cp.get("journeyNodes", [])]
                cp.pop("publishedJourneyNodes", None)
                cp.pop("publishedNurseSummary", None)
                # 严格权限隔离：患者与亲属提交给科室管理层的意见反馈对责任护士全程不可见
                cp["managementFeedbacks"] = []
                filtered_patients.append(cp)
        return {
            "nurses": copy.deepcopy(state["nurses"]),
            "patients": filtered_patients,
        }

    # 患者端与实名家属端：严格按每日单元独立过滤，仅展示已终审投放（published）的每日单元
    bound_pid = user["linkedPatientId"]
    filtered_patients = []
    for p in state["patients"]:
        if p.get("id") != bound_pid:
            continue
        cp = copy.deepcopy(p)
        visible_nodes: list[dict[str, Any]] = []
        for n in p.get("journeyNodes", []):
            if n.get("reviewStatus", "published") == "published":
                visible_nodes.append(_clean_node_copy(n))
            elif isinstance(n.get("_publishedSnapshot"), dict):
                snap = _clean_node_copy(n["_publishedSnapshot"])
                snap["reviewStatus"] = "published"
                visible_nodes.append(snap)
        cp["journeyNodes"] = visible_nodes
        cp.pop("publishedJourneyNodes", None)
        cp.pop("publishedNurseSummary", None)
        # 彻底剥离仅医护可见字段，防止抓包越权读取
        cp["swimlane"] = {
            "subtitle": "",
            "macroStages": [],
            "symptomTracks": [],
            "stakeholders": [],
        }
        cp["dailyBriefs"] = []
        cp["nurseDailyLogs"] = []
        cp["handoverLogs"] = []
        # 仅返回本人提交给科室管理层的意见反馈（含同身份演示示例），方便追踪科室改进回复
        own_fbs = []
        for fb in p.get("managementFeedbacks", []):
            fb_uid = fb.get("authorUserId", "")
            if fb_uid == user["id"] or (not fb_uid and fb.get("authorType") == role):
                own_fbs.append(copy.deepcopy(fb))
        cp["managementFeedbacks"] = own_fbs
        filtered_patients.append(cp)

    return {
        "nurses": [],
        "patients": filtered_patients,
    }


def mask_phone(phone: str) -> str:
    s = phone.strip()
    if len(s) >= 7:
        return f"{s[:3]}****{s[-4:]}"
    return s


def create_patient_auth_account(
    patient_id: str,
    patient_name: str,
    phone: Optional[str] = None,
    created_by: str = "陈主任",
) -> dict[str, Any]:
    """科室新建患者档案时同步创建患者登录账号与 6 位家庭快捷登录口令。"""
    conn = _conn()
    uid = f"u_pat_{patient_id}"
    ts = now_iso()
    clean_phone = (phone or "").strip() or None
    if clean_phone:
        dup = conn.execute("SELECT id FROM auth_users WHERE phone = ?", (clean_phone,)).fetchone()
        if dup:
            clean_phone = None
    default_pw = "123456"
    conn.execute(
        """
        INSERT INTO auth_users (
            id, username, phone, password_hash, role, display_name,
            title_or_relation, linked_entity_id, linked_patient_id,
            status, must_change_password, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, 'patient', ?, ?, ?, ?, 'active', 0, ?, '')
        ON CONFLICT DO NOTHING
        """,
        (
            uid, patient_id, clean_phone, hash_password(default_pw),
            patient_name, f"本人（住院号 {patient_id}）", patient_id, patient_id, ts,
        ),
    )
    quick_code = f"{secrets.randbelow(900000) + 100000}"
    conn.execute(
        """
        INSERT INTO auth_otp_codes (
            id, purpose, target_key, code, user_id, expires_at, used, created_by, created_at
        ) VALUES (?, 'patient_quick_code', ?, ?, ?, ?, 0, ?, ?)
        """,
        (f"qc_{secrets.token_hex(5)}", patient_id, quick_code, uid, future_iso(days=7), created_by, ts),
    )
    conn.commit()
    conn.close()
    return {"userId": uid, "username": patient_id, "quickCode": quick_code}


def get_demo_accounts_payload() -> list[dict[str, Any]]:
    """供登录页折叠「答辩演示快速填充」使用的体验账号目录（仅 DEMO_MODE=1 时开放）。"""
    return [
        {
            "role": "department",
            "roleLabel": "科室端",
            "displayName": "陈主任",
            "subtitle": "全科建档 / 账号权限管理 / 终审投放",
            "channel": "clinician",
            "username": "dept_admin",
            "password": "Pccm@2026",
        },
        {
            "role": "nurse",
            "roleLabel": "护士端",
            "displayName": "张晓梅（主管护师）",
            "subtitle": "负责陈建国（监 8 床）/ 查房上传 / 换班移交",
            "channel": "clinician",
            "username": "nurse_zhang",
            "password": "Nurse@2026",
        },
        {
            "role": "nurse",
            "roleLabel": "护士端",
            "displayName": "王思涵（护师）",
            "subtitle": "负责郭艳华（21 床）/ 肺间质纤维化照护",
            "channel": "clinician",
            "username": "nurse_wang",
            "password": "Nurse@2026",
        },
        {
            "role": "patient",
            "roleLabel": "患者端",
            "displayName": "陈建国（老陈，68岁）",
            "subtitle": "极致适老视图 / 支持 6 位家庭快捷口令直登",
            "channel": "patient_family",
            "username": "D40826",
            "phone": "13900004082",
            "quickCode": "886426",
        },
        {
            "role": "family",
            "roleLabel": "家属端",
            "displayName": "陈敏（女儿，绑定老陈）",
            "subtitle": "实名代填区分 / 祝福墙 / 已终审地图",
            "channel": "patient_family",
            "username": "fam_daughter",
            "phone": "13700002001",
            "password": "Family@2026",
            "inviteCodeSample": "PCCM-4082",
        },
    ]
