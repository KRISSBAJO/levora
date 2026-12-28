"""Run only Levora's local ACE-Step instance, releasing weights between sessions."""
import asyncio
import os
import time
from pathlib import Path

GIB = 1024 ** 3
PORT = int(os.environ.get("ACESTEP_API_PORT", "48731"))

def capacity_error(ram, disk):
    # Conservative budget for the float32 CPU model and Windows paging.
    if ram < 6 or disk < 5 or ram + disk < 24:
        need = max(5 - disk, 24 - ram - disk)
        if need > 0:
            return f"Making music needs about {int(need) + 1} GB more free space. Clear some of your disk, then try again."
        return "Other programs are using too much memory. Close some, then try again."
    return None

def main():
    import psutil
    import uvicorn
    from fastapi.responses import JSONResponse
    from acestep.api_server import app

    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=PORT))
    last_activity = time.monotonic()
    rendered = False
    pending = 0

    @app.middleware("http")
    async def protect(request, call_next):
        nonlocal last_activity, rendered, pending
        path = request.url.path
        if path == "/release_task":
            if pending:
                return JSONResponse({"error": "Wait for the current render to finish."})
            if not getattr(app.state, "_initialized", False):
                error = capacity_error(psutil.virtual_memory().available/GIB,
                                       psutil.disk_usage(str(Path.cwd())).free/GIB)
                if error:
                    return JSONResponse({"error": error})
            rendered = True
        if path not in ("/release_task", "/query_result", "/v1/audio"):
            return await call_next(request)
        pending += 1
        try:
            return await call_next(request)
        finally:
            last_activity = time.monotonic()
            pending -= 1

    async def run():
        import httpx
        async def monitor():
            async with httpx.AsyncClient(trust_env=False) as client:
                while not server.should_exit:
                    await asyncio.sleep(10)
                    if pending or time.monotonic()-last_activity < (120 if rendered else 900):
                        continue
                    try:
                        headers = {"Authorization": "Bearer "+os.environ["ACESTEP_API_KEY"]} if os.getenv("ACESTEP_API_KEY") else {}
                        response = await client.get(f"http://127.0.0.1:{PORT}/v1/stats",headers=headers)
                        jobs = response.json()["data"]["jobs"]
                        if not jobs["running"] and not jobs["queued"] and not pending and time.monotonic()-last_activity >= 120:
                            server.should_exit = True
                    except (httpx.HTTPError, KeyError, ValueError, TypeError):
                        continue
        watcher = asyncio.create_task(monitor())
        try:
            await server.serve()
        finally:
            watcher.cancel()
    asyncio.run(run())

if __name__ == "__main__":
    main()
