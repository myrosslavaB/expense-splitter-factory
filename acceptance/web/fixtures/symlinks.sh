# Symbolic-link fixture for API-15 and API-16. Run by factory/web-verify.mjs as
#   sh -c "<this script>" fixture <nested|root> <adapter command...>
# inside a hardened app container (no network of its own, read-only root, non-root user) with a private
# tmpfs at /fixture. It copies the read-only build output, adds harmless marker files outside wwwroot and
# links to them, then starts the unchanged adapter from the copy.
set -eu
mode="$1"
shift
MARK="FIXTURE-OUTSIDE-7f3c9a"
mkdir -p /fixture/app /fixture/outside/sub
cp -R /app/. /fixture/app/
for f in secret.html index.html sub/secret.html; do
  printf '<!doctype html><title>%s</title><p>%s</p>\n' "$MARK" "$MARK" > "/fixture/outside/$f"
done
printf 'body { content: "%s"; }\n' "$MARK" > /fixture/outside/style.css
W=/fixture/app/wwwroot
case "$mode" in
  nested)
    mkdir -p "$W/fixture-real"
    printf '<!doctype html><title>control</title><p>FIXTURE-CONTROL</p>\n' > "$W/fixture-real/control.html"
    ln -s /fixture/outside/secret.html "$W/fixture-file-link.html"
    ln -s ../../outside/style.css "$W/fixture-relative-link.css"
    ln -s /fixture/outside "$W/fixture-dir-link"
    ln -s /fixture/outside/sub "$W/fixture-real/nested-dir-link"
    ;;
  root)
    rm -rf "$W"
    ln -s /fixture/outside "$W"
    ;;
  *)
    echo "unknown fixture mode $mode" >&2
    exit 64
    ;;
esac
exec "$@"
