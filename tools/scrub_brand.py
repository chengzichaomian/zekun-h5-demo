#!/usr/bin/env python3
"""MacleH5Demo -> ZekunH5Demo：品牌与内网信息脱敏。

保留内联 base64 测试数据（saveImage / saveBase64Image 需要），只替换文本。
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEXT_SUFFIXES = {".js", ".json", ".html", ".css", ".md", ".sh", ".bat"}

RULES = [
    # ---- 内网 IP → 占位 CDN ----
    (r"http://10\.244\.226\.101/cdn/", "https://cdn.example.com/"),
    (r"http://10\.244\.226\.101/", "https://cdn.example.com/"),
    (r"http://his\.macle\.inhuawei\.com[^\s'\"`]*", "http://files.example.com/sample.zip"),

    # ---- 内网 Artifactory ----
    (r"https://cmc-szver-artifactory\.cmc\.tools\.huawei\.com[^\s\"`]*",
     "https://artifactory.example.com/jssdk/js-sdk.zip"),

    # ---- 品牌标识符 ----
    (r"macle-api-page", "zekun-api-page"),
    (r"MacleJSBridge", "ZekunJSBridge"),
    (r"MACLE_VERSION", "ZEKUN_VERSION"),
    (r'\.macle\.config\.json', '.zekun.config.json'),
    (r"MacleH5Demo", "ZekunH5Demo"),
    (r"macle-h5-demo", "zekun-h5-demo"),

    # ---- 品牌文案 ----
    (r"Macle H5小程序官方demo归档地址", "Zekun H5 小程序 JSSDK 示例"),
    (r"设置macle的api代理", "设置 zekun 的 api 代理"),
    (r"本demo优先关注macle的api", "本示例优先关注 zekun 的 api"),
    (r"JSSDK的官方Demo", "JSSDK 接口示例"),
    (r"jssdk的h5示例demo", "jssdk 的 h5 示例工程"),
    (r"Demo页面", "JSSDK 接口示例"),
    (r"macle版本号", "zekun 版本号"),
]


def main() -> None:
    changed = 0
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        try:
            original = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue

        text = original
        for pattern, repl in RULES:
            text = re.sub(pattern, repl, text)

        if text != original:
            path.write_text(text, encoding="utf-8", newline="")
            changed += 1

    print(f"已处理 {changed} 个文件")


if __name__ == "__main__":
    main()
