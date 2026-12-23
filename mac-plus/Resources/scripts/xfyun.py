"""讯飞录音文件转写大模型（中英文） https://www.xfyun.cn/doc/spark/asr_llm/Ifasr_llm.html

upload 只提交一次。调用方应立即保存返回的完整 ticket，之后仅调用 query。
"""
import base64
import hmac
import http.client
import json
import re
import secrets
import shutil
import ssl
import string
import subprocess
import tempfile
import wave
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode


EXTENSIONS = frozenset("m4a mp3 wav aac flac aif aiff caf ogg opus webm amr wma mp4 mov 3gp".split())
_HOST = "office-api-ist-dx.iflyaisol.com"
_MAX_BYTES = 500_000_000
_MAX_SECONDS = 5 * 3600
_MAX_RESPONSE = 64 * 1024 * 1024
_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,mp3,aac,aiff,flac,ogg,asf,amr,caf"
_UNCERTAIN = "未能确认讯飞是否收到录音。请先到讯飞核对订单，避免重复上传计费。"


class XFYunError(RuntimeError):
    """只提供可展示的错误，不回显 URL、服务端原文或密钥。"""


class UploadUncertain(XFYunError):
    """请求可能已提交，不可自动重试。"""


def _credentials(credentials):
    keys = ("appId", "apiKey", "apiSecret")
    if not isinstance(credentials, dict) or any(
        not isinstance(credentials.get(k), str) or not credentials[k].strip() for k in keys
    ):
        raise XFYunError("请配置讯飞录音文件转写大模型同一应用的 AppID、APIKey 和 APISecret。")
    return tuple(credentials[k].strip() for k in keys)


def _convert(src, folder):
    """去除原文件名和元数据，只取第一条音轨。长录音优先无损压缩。"""
    ffmpeg = shutil.which("ffmpeg", path="/opt/homebrew/bin:/usr/local/bin:/usr/bin")
    if ffmpeg:
        output = folder / "audio.flac"
        args = [ffmpeg, "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
                "-format_whitelist", _FORMATS, "-i", str(src), "-map", "0:a:0",
                "-map_metadata", "-1", "-map_chapters", "-1", "-ac", "1", "-ar", "16000",
                "-sample_fmt", "s16", "-t", str(_MAX_SECONDS + 1), "-c:a", "flac",
                "-fflags", "+bitexact", str(output)]
    else:
        output = folder / "audio.wav"
        args = ["/usr/bin/afconvert", "-f", "WAVE", "-d", "LEI16@16000",
                "--src-complexity", "line", "-c", "1", "--mix", str(src), str(output)]
    try:
        subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=1800, check=True)
        if ffmpeg:
            # FLAC STREAMINFO 的采样率、声道、位深、总帧数占 20/3/5/36 位。
            with output.open("rb") as f:
                head = f.read(26)
            bits = int.from_bytes(head[18:26], "big")
            if head[:4] != b"fLaC" or bits >> 36 != ((16000 << 8) | 15):
                raise ValueError()
            frames = bits & ((1 << 36) - 1)
        else:
            with wave.open(str(output), "rb") as f:
                if f.getparams()[:3] != (1, 2, 16000):
                    raise ValueError()
                frames = f.getnframes()
        if not frames:
            raise ValueError()
    except (OSError, subprocess.SubprocessError, ValueError, wave.Error, EOFError):
        raise XFYunError("本机未能转换音频，请检查录音、磁盘空间或安装 FFmpeg，再试一次。") from None
    if frames > 16000 * _MAX_SECONDS or output.stat().st_size > _MAX_BYTES:
        raise XFYunError("录音超过 5 小时或转换后超过 500 MB，请先分段。")
    return output, (frames + 15) // 16


def _post(endpoint, params, secret, body, size):
    uploading = endpoint == "upload"
    params["dateTime"] = datetime.now().astimezone().strftime("%Y-%m-%dT%H:%M:%S%z")
    query_string = urlencode(sorted(params.items()))
    signature = base64.b64encode(hmac.digest(secret.encode(), query_string.encode(), "sha1"))
    headers = {
        "Content-Type": "application/octet-stream" if uploading else "application/json",
        "Content-Length": str(size),
        "signature": signature.decode("ascii"),
    }
    try:
        context = ssl.create_default_context()
        if not context.cert_store_stats()["x509_ca"] and Path("/etc/ssl/cert.pem").exists():
            context.load_verify_locations("/etc/ssl/cert.pem")
        # 直接向固定 HTTPS 主机流式发送，不跟随重定向，不重传录音。
        conn = http.client.HTTPSConnection(_HOST, timeout=120 if uploading else 45,
                                           context=context, blocksize=128 * 1024)
        try:
            conn.request("POST", "/v2/" + endpoint + "?" + query_string, body, headers)
            response = conn.getresponse()
            if not uploading and response.status == 429:
                return None
            if response.status != 200:
                raise ValueError()
            raw = response.read(_MAX_RESPONSE + 1)
        finally:
            conn.close()
        if len(raw) > _MAX_RESPONSE:
            raise ValueError()
        payload = json.loads(raw)
        if not isinstance(payload, dict) or not re.fullmatch(r"[0-9]{1,7}", str(payload.get("code"))):
            raise ValueError()
    except (OSError, http.client.HTTPException, ValueError, RecursionError):
        if uploading:
            raise UploadUncertain(_UNCERTAIN) from None
        raise XFYunError("暂时无法读取讯飞结果。请检查网络，稍后用原任务继续查询。") from None
    code = str(payload["code"]).zfill(6)
    if code == "000000":
        return payload.get("content") if isinstance(payload.get("content"), dict) else {}
    if not uploading and code in ("100012", "100013"):
        return None
    reason = {
        "000002": "请检查 APIKey", "100001": "订单不存在或状态异常，请核对账号和订单",
        "100003": "请求参数有误", "100006": "上传音频异常，请先核对订单",
        "100007": "请检查中英文套餐权限和剩余时长", "100008": "请校准系统时间",
        "100009": "请检查同一应用的 AppID、APIKey 和 APISecret",
        "100012": "请求过于频繁，请稍后再试", "100030": "文件格式不受支持",
    }.get(code, "请核对讯飞控制台中的服务状态和订单")
    raise XFYunError(f"讯飞返回 {code}，{reason}。")


def upload(path, credentials):
    """提交一次，返回仅含 orderId、signatureRandom 的查询凭据。"""
    app, key, secret = _credentials(credentials)
    nonce = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(16))
    submitted = False
    try:
        src = Path(path).absolute()
        if src.suffix.lower()[1:] not in EXTENSIONS or not src.is_file() or not src.stat().st_size:
            raise XFYunError("请选择非空、可读取的音频文件，如 M4A、MP3 或 WAV。")
        with tempfile.TemporaryDirectory(prefix="interview-audio-") as folder:
            file, duration = _convert(src, Path(folder))
            size = file.stat().st_size
            params = dict(appId=app, accessKeyId=key, signatureRandom=nonce, fileSize=size,
                          fileName=file.name, duration=duration, language="autodialect",
                          roleType=1, roleNum=0, eng_smoothproc="false", eng_colloqproc="false")
            with file.open("rb") as stream:
                submitted = True
                content = _post("upload", params, secret, stream, size)
    except OSError:
        if submitted:
            raise UploadUncertain(_UNCERTAIN) from None
        raise XFYunError("本机无法读取或转换录音，请检查文件和磁盘空间。") from None
    order = content.get("orderId")
    if not isinstance(order, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,160}", order):
        raise UploadUncertain(_UNCERTAIN)
    return dict(orderId=order, signatureRandom=nonce)


def _decoded(value):
    return json.loads(value) if isinstance(value, str) else value


def _transcript(result):
    lines = []
    try:
        data = _decoded(result)
        for part in data.get("lattice2") or data["lattice"]:
            sentence = _decoded(part["json_1best"])["st"]
            words = []
            for segment in sentence["rt"]:
                for token in segment["ws"]:
                    candidates = token.get("cw")
                    if candidates:
                        words.append(candidates[0]["w"])
            text = "".join(words).strip()
            if not text:
                continue
            if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]", text):
                raise ValueError()
            ms = int(sentence["bg"])
            if ms < 0:
                raise ValueError()
            minutes, seconds = divmod(ms // 1000, 60)
            hours, minutes = divmod(minutes, 60)
            role = str(sentence.get("rl"))
            speaker = "说话人 " + role if re.fullmatch(r"[1-9][0-9]*", role) else "说话人未区分"
            text = " ".join(text.splitlines())
            lines.append(f"[{hours:02}:{minutes:02}:{seconds:02}] {speaker}：{text}")
    except (KeyError, AttributeError, IndexError, ValueError, TypeError, RecursionError, OverflowError):
        raise XFYunError("讯飞已完成转写，但返回的内容格式异常。请保留原任务重新查询。") from None
    if not lines:
        raise XFYunError("讯飞未识别出可用文字，请先检查录音是否有清晰的人声。")
    return "\n".join(lines)


def query(ticket, credentials):
    """单次查询，不上传。处理中返回 None，已完成返回带时间戳和说话人的逐字稿。"""
    _, key, secret = _credentials(credentials)
    if (not isinstance(ticket, dict)
            or not isinstance(ticket.get("orderId"), str)
            or not isinstance(ticket.get("signatureRandom"), str)
            or not re.fullmatch(r"[A-Za-z0-9_-]{1,160}", ticket["orderId"])
            or not re.fullmatch(r"[A-Za-z0-9]{16}", ticket["signatureRandom"])):
        raise XFYunError("本机缺少完整的讯飞订单记录，请先在讯飞核对订单。")
    params = dict(accessKeyId=key, signatureRandom=ticket["signatureRandom"],
                  orderId=ticket["orderId"], resultType="transfer")
    content = _post("getResult", params, secret, b"{}", 2)
    if content is None:
        return None
    info = content.get("orderInfo")
    if not isinstance(info, dict) or info.get("orderId") != ticket["orderId"]:
        raise XFYunError("讯飞返回的订单与本次录音不符，请保留原任务重新查询。")
    status = str(info.get("status"))
    if status in ("0", "3"):
        return None
    if status == "4":
        return _transcript(content.get("orderResult"))
    reason = {"1": "音频上传失败", "2": "音频转码失败", "3": "语音识别失败",
              "4": "录音超过 5 小时", "5": "音频时长校验失败", "6": "录音为静音"}
    raise XFYunError("讯飞未能完成转写，" + reason.get(str(info.get("failType")), "请核对订单状态") + "。")
