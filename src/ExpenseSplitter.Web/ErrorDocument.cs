using System.Text.Json;

namespace ExpenseSplitter.Web;

/// <summary>Adapter error codes and the error document in the engine's format.</summary>
internal static class ErrorDocument
{
    public const string ForbiddenHost = "FORBIDDEN_HOST";
    public const string MethodNotAllowed = "METHOD_NOT_ALLOWED";
    public const string ForbiddenOrigin = "FORBIDDEN_ORIGIN";
    public const string UnsupportedMediaType = "UNSUPPORTED_MEDIA_TYPE";
    public const string RequestTooLarge = "REQUEST_TOO_LARGE";
    public const string EngineTimeout = "ENGINE_TIMEOUT";
    public const string EngineFailure = "ENGINE_FAILURE";
    public const string NotFound = "NOT_FOUND";
    public const string InternalError = "INTERNAL_ERROR";

    /// <summary>Writes <c>{"error":{"code":"...","message":"..."}}</c> followed by a line feed.</summary>
    public static byte[] Create(string code, string message)
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteStartObject("error");
            json.WriteString("code", code);
            json.WriteString("message", message);
            json.WriteEndObject();
            json.WriteEndObject();
        }
        buffer.WriteByte((byte)'\n');
        return buffer.ToArray();
    }
}
