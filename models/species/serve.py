"""
Runs the packed model on this computer, and answers as SageMaker does.

    uv run python serve.py        then set LOOK_URL=http://127.0.0.1:8080/invocations for the site
"""
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

from facts import WORK

sys.path.insert(0, str(WORK / "package/code"))
from inference import model_fn, transform_fn  # noqa: E402

namer = model_fn(str(WORK / "package"))


class Answer(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            status, body = 200, transform_fn(namer, self.rfile.read(int(self.headers["content-length"]))).encode()
        except Exception as error:  # Whatever is wrong with a photo, the next one still gets its answer.
            print(error, file=sys.stderr)
            status, body = 400, b"{}"
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


print("Ready on http://127.0.0.1:8080/invocations", flush=True)
HTTPServer(("127.0.0.1", 8080), Answer).serve_forever()
