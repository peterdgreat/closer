// R2's S3 endpoint can return InvalidArgument for a missing Authorization header.
// Only accept this exact error after the same object was read successfully with a signature.
export async function unsignedReadDenied(response) {
  if (response.status === 401 || response.status === 403) return true;
  if (response.status !== 400 || response.headers.get("content-type")?.split(";")[0].trim() !== "application/xml") {
    return false;
  }
  const body = (await response.text()).trim().replace(/^<\?xml[^?]*\?>\s*/, "");
  return body === "<Error><Code>InvalidArgument</Code><Message>Authorization</Message></Error>";
}
