// Runs in CloudFront for every page. The pages are files, so /parks/yell is
// kept as /parks/yell.html. Written for the cloudfront-js-2.0 runtime.
function handler(event) {
  var request = event.request;
  var path = request.uri.replace(/\/+$/, "");
  var last = path.slice(path.lastIndexOf("/") + 1);
  if (path === "") request.uri = "/index.html";
  else if (path.indexOf("/life/data/") === 0 || last.indexOf(".") !== -1) request.uri = path;
  else request.uri = path + ".html";
  return request;
}
