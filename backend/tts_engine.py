"""
自然温暖中文神经语音合成引擎（Matcha-TTS 标贝真人女声 + Vocos 22kHz 声码器）

优先级：
1. 本地离线神经语音：sherpa-onnx + matcha-icefall-zh-baker + vocos-22khz-univ（阿里云主站 100% 离线稳定，温暖播音女声，RTF ~0.26）
2. 云端神经语音：edge-tts zh-CN-XiaoxiaoNeural（适用于海外/Vercel 等可直连微软神经语音节点）
3. 本机 macOS 原生语音（仅本地开发兜底）
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import os
import re
import shutil
import subprocess
import tempfile
import threading
import wave
from pathlib import Path
from typing import Any

_MODEL_LOCK = threading.Lock()
_MATCHA_TTS: Any = None
_MATCHA_INIT_FAILED = False
_MEM_CACHE: dict[str, tuple[bytes, str, str]] = {}
_MEM_CACHE_MAX = 80

DEFAULT_MODEL_CANDIDATES = [
    os.environ.get("PCCM_TTS_MODEL_DIR", "").strip(),
    "/opt/pccm-journey-platform/models/matcha-zh-baker",
    str(Path(__file__).resolve().parent / "models" / "matcha-zh-baker"),
]


def _resolve_model_dir() -> Path | None:
    for raw in DEFAULT_MODEL_CANDIDATES:
        if not raw:
            continue
        p = Path(raw)
        if (p / "model-steps-3.onnx").is_file() and (p / "vocos-22khz-univ.onnx").is_file():
            return p
    return None


def _resolve_disk_cache_dir() -> Path | None:
    env_dir = os.environ.get("PCCM_TTS_CACHE_DIR", "").strip()
    if env_dir:
        d = Path(env_dir)
    elif Path("/opt/pccm-journey-platform/data").is_dir():
        d = Path("/opt/pccm-journey-platform/data/tts_cache")
    else:
        return None
    try:
        d.mkdir(parents=True, exist_ok=True)
        return d
    except OSError:
        return None


def prepare_chinese_tts_text(raw: str) -> str:
    """将临床简称、符号与百分比转为自然温润的中文口语播报文本，避免神经模型吞字或生硬停顿。"""
    text = re.sub(r"\s+", " ", (raw or "").strip())
    if not text:
        return ""

    # 去除括号、引号、破折号等易触发 OOV 的符号，替换为自然停顿
    text = text.replace("【", "").replace("】", "，")
    text = text.replace("（", "，").replace("）", "，")
    text = text.replace("(", "，").replace(")", "，")
    text = text.replace("“", "").replace("”", "").replace('"', "").replace("'", "")
    text = text.replace("「", "").replace("」", "").replace("《", "").replace("》", "")
    text = text.replace("→", "转至").replace("->", "转至")
    text = text.replace("–", "至").replace("—", "，").replace("~", "至")
    text = text.replace("／", "，").replace("/", "，")
    text = text.replace("·", "，").replace("•", "，")
    text = text.replace("Ⅰ", "一").replace("Ⅱ", "二").replace("Ⅲ", "三").replace("Ⅳ", "四")
    text = re.sub(r"[#*_`<>|]", "", text)

    # 常见呼吸与危重症临床缩写转自然中文
    replacements = [
        (r"SpO[2₂]", "血氧"),
        (r"\bFiO[2₂]\b", "吸氧浓度"),
        (r"\bICU\b", "重症监护室"),
        (r"\bPCCM\b", "呼吸与危重症医学科"),
        (r"\bCOPD\b", "慢阻肺"),
        (r"\bNIV\b", "无创呼吸机"),
        (r"\bCT\b", "肺部影像"),
        (r"\bHR\b", "心率"),
        (r"\bPR\b", "脉搏"),
        (r"\bRR\b", "呼吸频率"),
        (r"\bb[po]m\b", "次每分"),
        (r"\bmmHg\b", "毫米汞柱"),
        (r"\bL/min\b", "升每分"),
        (r"\bmg\b", "毫克"),
        (r"\bmL\b", "毫升"),
    ]
    for pattern, repl in replacements:
        text = re.sub(pattern, repl, text, flags=re.IGNORECASE)

    # 百分比与残留百分号转为自然中文
    text = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"百分之\1", text)
    text = text.replace("%", "百分比")
    # 温度符号
    text = re.sub(r"(\d+(?:\.\d+)?)\s*℃", r"\1摄氏度", text)
    # 去除无法朗读的 Emoji
    text = re.sub(
        r"[\U0001F300-\U0001FAFF\u2600-\u27BF]+",
        "",
        text,
    )
    # 收敛多余标点
    text = re.sub(r"[，,、]{2,}", "，", text)
    text = re.sub(r"[。.]{2,}", "。", text)
    text = text.strip(" ，,")
    return text[:520]


def _get_matcha_tts() -> Any | None:
    global _MATCHA_TTS, _MATCHA_INIT_FAILED
    if _MATCHA_TTS is not None:
        return _MATCHA_TTS
    if _MATCHA_INIT_FAILED:
        return None
    mdir = _resolve_model_dir()
    if mdir is None:
        return None
    with _MODEL_LOCK:
        if _MATCHA_TTS is not None:
            return _MATCHA_TTS
        if _MATCHA_INIT_FAILED:
            return None
        try:
            import sherpa_onnx  # type: ignore

            rule_fsts = ",".join(
                str(mdir / f)
                for f in ("phone.fst", "date.fst", "number.fst")
                if (mdir / f).is_file()
            )
            cfg = sherpa_onnx.OfflineTtsConfig(
                model=sherpa_onnx.OfflineTtsModelConfig(
                    matcha=sherpa_onnx.OfflineTtsMatchaModelConfig(
                        acoustic_model=str(mdir / "model-steps-3.onnx"),
                        vocoder=str(mdir / "vocos-22khz-univ.onnx"),
                        lexicon=str(mdir / "lexicon.txt"),
                        tokens=str(mdir / "tokens.txt"),
                        dict_dir=str(mdir / "dict"),
                    ),
                    num_threads=2,
                    provider="cpu",
                ),
                rule_fsts=rule_fsts,
                max_num_sentences=1,
            )
            _MATCHA_TTS = sherpa_onnx.OfflineTts(cfg)
            return _MATCHA_TTS
        except Exception:
            _MATCHA_INIT_FAILED = True
            return None


def warmup_tts_model_async() -> None:
    """服务启动时在后台预热标贝神经声线模型，确保用户首次点击即刻流畅播报。"""
    if _resolve_model_dir() is None:
        return

    def _run() -> None:
        _get_matcha_tts()

    threading.Thread(target=_run, daemon=True, name="tts-warmup").start()


def _samples_to_wav_bytes(samples: Any, sample_rate: int) -> bytes:
    """将 [-1, 1] 浮点采样做清晰响度归一化（峰值 0.90）并编码为 16-bit PCM WAV。"""
    import array

    vals = [float(s) for s in samples]
    peak = max((abs(v) for v in vals), default=0.0)
    gain = min(2.2, 0.90 / peak) if peak > 1e-4 else 1.0

    pad = int(sample_rate * 0.04)
    pcm = array.array("h", [0] * pad)
    for v in vals:
        sv = v * gain
        if sv > 0.96:
            sv = 0.96
        elif sv < -0.96:
            sv = -0.96
        pcm.append(int(sv * 32767.0))
    pcm.extend([0] * pad)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def _synthesize_with_matcha(text: str, rate: int) -> tuple[bytes, str, str] | None:
    tts = _get_matcha_tts()
    if tts is None:
        return None
    # 适老温润语速：默认 rate=175 映射为 speed=0.95（略缓于播音室标准，温暖舒缓）
    speed = max(0.78, min(1.25, (rate / 175.0) * 0.95))
    audio = tts.generate(text, sid=0, speed=speed)
    if not audio or len(audio.samples) < 200:
        return None
    wav_bytes = _samples_to_wav_bytes(audio.samples, int(audio.sample_rate))
    return wav_bytes, "audio/wav", "matcha-baker-neural"


def _synthesize_with_edge_tts(text: str, rate: int) -> tuple[bytes, str, str] | None:
    """云端（如 Vercel 海外节点）回退使用微软晓晓温暖女声神经语音。"""
    try:
        import edge_tts  # type: ignore
    except Exception:
        return None

    pct = int(round(((rate - 175) / 175.0) * 40)) - 6
    pct = max(-25, min(25, pct))
    rate_str = f"{pct:+d}%"

    async def _run() -> bytes:
        comm = edge_tts.Communicate(text, voice="zh-CN-XiaoxiaoNeural", rate=rate_str)
        chunks = bytearray()
        async for chunk in comm.stream():
            if chunk.get("type") == "audio":
                chunks.extend(chunk["data"])
        return bytes(chunks)

    try:
        mp3_bytes = asyncio.run(asyncio.wait_for(_run(), timeout=8.0))
        if len(mp3_bytes) > 400:
            return mp3_bytes, "audio/mpeg", "edge-xiaoxiao-neural"
    except Exception:
        return None
    return None


def _synthesize_with_macos_say(text: str, rate: int) -> tuple[bytes, str, str] | None:
    if not shutil.which("say"):
        return None
    tmp_wav = ""
    try:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            tmp_wav = tf.name
        # 优先挑选 macOS 较柔和的中文声线
        for voice in ("Meijia", "Tingting", ""):
            cmd = ["say", "-r", str(rate), "--data-format=LEI16@22050", "-o", tmp_wav]
            if voice:
                cmd[1:1] = ["-v", voice]
            cmd.append(text)
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
            if proc.returncode == 0 and os.path.exists(tmp_wav) and os.path.getsize(tmp_wav) > 200:
                return Path(tmp_wav).read_bytes(), "audio/wav", f"macos-say-{voice or 'default'}"
    except Exception:
        return None
    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            try:
                os.unlink(tmp_wav)
            except OSError:
                pass
    return None


def synthesize_natural_chinese_speech(raw_text: str, rate: int = 175) -> tuple[bytes, str, str] | None:
    """合成温暖自然的中文语音，返回 (audio_bytes, media_type, engine_tag) 或 None。"""
    clean = prepare_chinese_tts_text(raw_text)
    if not clean:
        return None
    safe_rate = max(120, min(240, int(rate or 175)))
    cache_key = hashlib.sha256(f"v2-natural:{safe_rate}:{clean}".encode("utf-8")).hexdigest()

    cached = _MEM_CACHE.get(cache_key)
    if cached:
        return cached

    disk_dir = _resolve_disk_cache_dir()
    if disk_dir is not None:
        wav_path = disk_dir / f"{cache_key}.wav"
        if wav_path.is_file() and wav_path.stat().st_size > 400:
            data = wav_path.read_bytes()
            result = (data, "audio/wav", "matcha-baker-neural-cache")
            _MEM_CACHE[cache_key] = result
            return result

    result = (
        _synthesize_with_matcha(clean, safe_rate)
        or _synthesize_with_edge_tts(clean, safe_rate)
        or _synthesize_with_macos_say(clean, safe_rate)
    )
    if result is None:
        return None

    audio_bytes, media_type, engine_tag = result
    if len(_MEM_CACHE) >= _MEM_CACHE_MAX:
        _MEM_CACHE.pop(next(iter(_MEM_CACHE)))
    _MEM_CACHE[cache_key] = result

    if disk_dir is not None and media_type == "audio/wav":
        try:
            (disk_dir / f"{cache_key}.wav").write_bytes(audio_bytes)
        except OSError:
            pass

    return result
