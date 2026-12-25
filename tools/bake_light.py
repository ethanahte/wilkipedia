#!/usr/bin/env python3
"""Work out the bounced light on the quad (campus/light/summer.bin, winter.bin).

    python3 tools/bake_light.py          then open the two addresses it prints, one after the other

The page itself does the work (tools/bake_light.js): from 27,040 points over the whole quad it looks at the 3D campus in every
direction and adds up the light arriving there, twice over, so light that has bounced twice is in it. Run it again when
something big on the quad moves (a tree, the umbrellas, the ground's colours); each takes some minutes. This only serves the files and takes
the results back; it listens on this computer alone.
"""
import http.server, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a): super().__init__(*a, directory=str(ROOT))
    def log_message(self, *a): pass
    def do_PUT(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not re.fullmatch(r"/campus/light/(summer|winter)\.bin", self.path) or n > 500_000: return self.send_error(403)
        out = ROOT / self.path[1:]; out.parent.mkdir(exist_ok=True); out.write_bytes(self.rfile.read(n))
        self.send_response(204); self.end_headers(); print("wrote", out.relative_to(ROOT), n, "bytes", flush=True)

if __name__ == "__main__":
    for s in ("summer", "winter"): print(f"http://localhost:8767/campus/?season={s}&view=walk", flush=True)
    print("then, in the page's console:  (await import('/tools/bake_light.js')).bake()", flush=True)
    http.server.ThreadingHTTPServer.request_queue_size = 128      # (the page asks for some fifty files at once)
    http.server.ThreadingHTTPServer(("127.0.0.1", 8767), H).serve_forever()
