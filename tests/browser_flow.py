"""Isolated Chromium check for encrypted recovery and offline queues; requires playwright."""
from pathlib import Path
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[1]


def note(page, text):
    page.locator("#note").fill(text)
    page.locator("#note-form button").click()


def run(browser, url):
    device=browser.new_context(viewport={"width":390,"height":844})
    page=device.new_page()
    page.goto(url)
    expect(page.locator(".balance-number")).to_have_text("₹1,800")
    page.evaluate("navigator.serviceWorker.ready")
    page.wait_for_function("!!navigator.serviceWorker.controller")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    page.locator("#vault-switch").click()
    page.locator("[data-action=create]").click()
    page.locator("[data-action=make-code]").click()
    code=page.locator(".recovery-code").inner_text()
    page.locator("#code-saved").check()
    page.locator("[data-action=finish-create]").click()
    expect(page.locator(".balance-number")).to_have_text("₹0")
    expect(page.locator("#sync-label")).to_have_text("Backed up")

    device.set_offline(True)
    page.reload()
    expect(page.locator("#vault-switch")).to_contain_text("Personal ledger")
    page.locator("[data-action=text]").click()
    note(page,"I worked eight hours for Meena, wage seven hundred, received four hundred.")
    expect(page.locator("#review")).to_contain_text("₹300")
    note(page,"No, I received 500, not 400.")
    expect(page.locator("#review")).to_contain_text("₹200")
    expect(page.locator(".balance-number")).to_have_text("₹0")
    page.locator("[data-v=save]").click()
    page.locator("[data-v=done]").click()
    expect(page.locator(".balance-number")).to_have_text("₹200")
    page.reload()
    expect(page.locator(".balance-number")).to_have_text("₹200")
    device.set_offline(False)
    expect(page.locator("#sync-label")).to_have_text("Backed up", timeout=32000)

    fresh=browser.new_context(viewport={"width":1280,"height":800})
    restored=fresh.new_page()
    restored.goto(url)
    restored.locator("#vault-switch").click()
    restored.locator("[data-action=restore]").click()
    restored.locator("[name=code]").fill(code)
    restored.locator("#restore-form button").click()
    expect(restored.locator(".balance-number")).to_have_text("₹200", timeout=15000)
    restored.locator("[data-action=text]").click()
    note(restored,"Meena paid me another 100 today.")
    expect(restored.locator("#speech-output")).to_contain_text("₹100")
    restored.locator("[data-v=save]").click()
    restored.locator("[data-v=done]").click()
    expect(restored.locator(".balance-number")).to_have_text("₹100")
    restored.locator("#vault-switch").click()
    restored.locator("[data-action=lock]").click()
    expect(restored.locator("#vault-switch")).to_contain_text("Sample ledger")
    restored.locator("#vault-switch").click()
    restored.locator("[data-action=restore]").click()
    expect(restored.locator("#restore-form")).to_be_visible()
    fresh.close();device.close()


def main():
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1];sock.close()
        venv=ROOT/".venv"/"Scripts"/"python.exe"
        executable=str(venv) if venv.exists() else sys.executable
        server=subprocess.Popen([executable,"-m","uvicorn","server:app","--port",str(port)],cwd=ROOT,
            env={**os.environ,"SHRAMVAANI_DATA_DIR":tmp},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        url=f"http://127.0.0.1:{port}"
        try:
            for _ in range(100):
                try:
                    with urlopen(url+"/api/health",timeout=1):
                        break
                except OSError:
                    time.sleep(.1)
            with sync_playwright() as p:
                channel=os.getenv("SHRAMVAANI_TEST_BROWSER","chrome")
                browser=p.chromium.launch(channel=channel if channel!="chromium" else None)
                run(browser,url)
                browser.close()
            data=(Path(tmp)/"ledger.sqlite3").read_bytes()
            assert b"Meena" not in data and b"SV1-" not in data
            print("PASS: mobile layout, encrypted offline edit, reload, reconnect, second-device recovery, confirmed payment and locking.")
        finally:
            server.terminate();server.wait(timeout=10)


if __name__=="__main__":
    main()
