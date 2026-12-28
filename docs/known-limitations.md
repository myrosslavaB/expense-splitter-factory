# Known Limitations

## KL-1 Standard input larger than about 2 GiB ends with an unhandled exception (v1.0.0, still present in v2.0.0)

| Item | Detail |
|---|---|
| Releases | `v1.0.0` (`4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d`) and `v2.0.0`. `src/ExpenseSplitter/App.cs` is byte-identical in both. |
| Source | Codex review of the accepted candidate, severity **medium**, category edge-case, not blocking (only critical and high findings block acceptance). Evidence: `evidence/4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d/review.json`. Reported again, with the same severity, in the v2 slice S2 review: `evidence/0f5c0846ca0000b4a29baaab900459c8a5824846/review.json`. The S1 and S3 reviews reported no findings. |
| Location | `src/ExpenseSplitter/App.cs`, `ReadToEnd` and `Run` |
| Behavior | `App.ReadToEnd` copies all of standard input into a `MemoryStream`, and `App.Run` catches only `InputException`. If standard input is larger than the `MemoryStream` capacity (about 2 GiB), for example a document padded with whitespace, the program ends with an unhandled exception. It should return the `INVALID_JSON` error document with exit code 2. |
| Requirements affected | NFR-3 (invalid input never ends with an unhandled exception). The specification sets no input size limit. |
| Acceptance coverage | None. No acceptance case uses input of this size, so `acceptance-test` doesn't detect it. |
| Impact | Low. Normal inputs are a few kilobytes. It only happens with deliberately oversized input. Nothing is written to standard output, so no wrong result is reported. |
| Status | Open. Accepted for v1.0.0 and v2.0.0, and out of scope for the approved v2 change (design R9). A fix needs a new requirement, for example an input size limit with a defined error, and its own acceptance case, delivered through the factory on a new baseline. |
