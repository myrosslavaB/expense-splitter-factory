# Commit SHA map: recorded → published

This repository is a privacy-cleaned copy of the private repository the factory ran in. Its history was rewritten for two reasons only:

- the author, committer and tagger email is replaced with a placeholder;
- four old file versions that contained a local Windows user path are replaced. They are three versions of `docs/qa/preflight.json` and one of `evidence/runs/2026-12-28T13-30-56-520Z/attempt-1.log`, sanitized the same way as the current evidence (`%USERPROFILE%`, `<user>`).

Commit messages and dates and every other file are byte-identical, so **every commit SHA changed**. The evidence, the run records, the assessment and the video show the SHAs **recorded** at run time. They are not rewritten. Use this map to find the published commit. The dashboard reads [sha-map.json](sha-map.json) and translates automatically.

## Key commits

| Role | Recorded SHA | Published SHA |
|---|---|---|
| Baseline v1 (rounding experiment verifier) | `4015027` | `27309ab` |
| Planted rounding defect: REJECTED 29/35 | `39c469e` | `bd2cc6d` |
| v1 candidate: ACCEPTED 35/35 | `4e7cce8` | `b4d4cf3` |
| Baseline B1 | `62daac3` | `ea121fe` |
| S1 candidate: ACCEPTED 53/53 | `d50defe` | `5cc3633` |
| Baseline B2 | `d503244` | `2900576` |
| S2 candidate: ACCEPTED 71/71 | `0f5c084` | `15b7d74` |
| Baseline B3 (release verifier) | `fb8c8f8` | `2b010fd` |
| S3 candidate: ACCEPTED 84/84 | `881ccff` | `fe9cc2e` |
| Release commit: ACCEPTED 84/84, unit tests 52/52 | `c902339` | `699cc83` |
| Release v2.0.0 | `46844c8` | `7bcaf8b` |
| Baseline WB1 (web run 1) | `d8688e6` | `3c01f50` |
| Web run 1, attempt 1: UNIT_TESTS_FAILED | `6fe49e8` | `70320f2` |
| Web run 1, attempt 2: review blocked | `670e19d` | `03604ec` |
| Web run 1, attempt 3: review blocked | `2c4d3d5` | `167da83` |
| Baseline WB1′ (web run 2) | `94668d7` | `95103ae` |
| Web run 2, attempt 1: review blocked | `4e5ea4e` | `7d90fab` |
| Web run 2, attempt 2: review blocked | `87d0bb3` | `c09b661` |
| Web run 2, attempt 3: review blocked | `ab3ed7e` | `397f154` |

## All 42 commits (oldest first)

| Recorded | Published | Original refs | Subject |
|---|---|---|---|
| `f8bf527d3e6a1ec8cb42a7636a82e88dd84cdc1c` | `1268a39a7f47e70c8c1010155a2009ab47d91a63` |  | Add Expense Splitter factory baseline |
| `4015027629acca8860ca482920dbdb4179a16327` | `27309ab994cafb926a410b5e80b1461c5723b089` | `factory/docker-sandbox` | Run candidate code in a Docker sandbox |
| `4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d` | `b4d4cf3712a3ced861db402a10deca6f90aa6a42` | `factory/2026-12-28T12-15-47-127Z`, `tag v1.0.0` | factory: attempt 1 |
| `39c469e55bb269da6596b08263cdd55b3b34844a` | `bd2cc6d2f967bc4e9ec58d98ff6d4d31f6730a1a` | `experiment/v1-rounding-defect` | experiment: drop remainder allocation (known v1 rounding defect) |
| `4db909788caeec42e69fef22f77c6465322b52fd` | `b111c6e7af5c5f3d3c0b35493997bc3b65b40b08` |  | Preserve v1 evidence and the known-defect experiment |
| `7d6fac546aad953728b80abce2b8b7723ed2d670` | `be208fa1e50d43408d07c4f2b5cf27e35f65c9ca` |  | Add v2 change proposal: flexible splits and settlement (draft) |
| `71f5fe42db113e9ac3c643212ccc3e1bdc230c95` | `4ee7c7e78aa172c9fbb4a90aba3e9732d85ad6cf` |  | Document v1 known limitation KL-1 |
| `62daac3d6123ab97dacdcc6d57d804d2e6d64368` | `ea121fe4e551f2ab573c4de1029e5c3faf2efb47` |  | Baseline B1: v2 slice S1 (add-expense-scope) |
| `cf0b7ea520a7b92b1df6c515ab74d76638ac7ec0` | `7c2a116f161ecddcb8be5b9c09e6840df98849b1` |  | Record B1 readiness evidence |
| `73d7bb9cb1552c5c62f1748a556728db067da930` | `57948d4cb2df4e52ae68d366b6a99fcf5c08f962` |  | Record v2 slice S1 run evidence |
| `9c6eb60ce48ec1140b5321457dcfaeb287bd2c02` | `f8c988a420ddcc9e6f3906072c02a455187ac026` |  | Keep protected OpenSpec tasks identical to baseline B1 |
| `d6c9fafff63328387f0e25f197f95692fe81fa3a` | `0a5be96135c864107b07b1f30e9b75deaff4d6f4` |  | Add read-only local factory evidence dashboard |
| `d50defe46cd73c109e4ef5a3adc41ff430eb9585` | `5cc3633c9ea95d5b264440a3f6912163ca00e7ab` | `factory/2026-12-28T12-55-52-001Z`, `tag v2-s1-accepted` | factory: attempt 1 |
| `bf5b0c3fb6c3486714144dd36c8a5fb4753db999` | `33dca99d0f86e93ccbfbcf34027cbd0e5f5523c1` |  | Start slice S2 from the accepted S1 candidate d50defe |
| `d5032442aaaadd9e715e00b87f4ed2415f4e39fe` | `2900576bfa2b6a1fff2bbe515cc12f0c883cee8f` |  | Baseline B2: v2 slice S2 (add-weighted-splitting) |
| `b02d7154b73a6f462b0e8b660de3817ae33510db` | `0d440a2785d4e6e8d0daf9563a1dc9c441db3a4c` |  | Record B2 readiness evidence |
| `48b3ee3216f45283df6497d7dafb8de9ac53044e` | `c20fb58c3e1c03a969093c572f5ed30c891d460c` |  | Record v2 slice S2 run evidence |
| `0f5c0846ca0000b4a29baaab900459c8a5824846` | `15b7d749b5af39074644b2527ed1645dc55e9b8b` | `factory/2026-12-28T13-19-22-999Z`, `tag v2-s2-accepted` | factory: attempt 1 |
| `37fb110ef2b9ee3fb804fba34b3f98600c4b3f56` | `65d9bf58e1de81396b84b0147042d82152f018b2` |  | Start slice S3 from the accepted S2 candidate 0f5c084 |
| `fb8c8f8220e48f50db2f915c78e3ed343d7f358f` | `2b010fdd440379e3983fc1736f7bc438bc1ef6a4` |  | Baseline B3: v2 slice S3 (add-settlement) |
| `a561eb3eefc7e9cb1b960cf1eb018357c642c589` | `cb0bdb30cde50be0e610381c3c2df90c15740e32` |  | Record B3 readiness evidence |
| `b68b4605fb580463643ad0d72c8e3c6572060d59` | `16a7035ee08c18afaff784fe997b7605446979b9` |  | Record v2 slice S3 run evidence |
| `881ccfff8ba0c3d650ff4a040b7fbe4a52b3306b` | `fe9cc2e5c0939f4c8225846300996b5d83850cc6` | `factory/2026-12-28T13-30-56-520Z`, `tag v2-s3-accepted` | factory: attempt 1 |
| `d6e026e109d5927811a337e4c4893a92e831d126` | `6cea2464a728633df79d996d6157ecb845741eb8` |  | Integrate the accepted S3 candidate 881ccff |
| `c902339bb6b81be3302040f0ddd798160d945163` | `699cc836b7c5b5ef06a3e5f0c15abffc5a174756` |  | Release v2.0.0: archive the v2 change and update delivery docs |
| `37e6fa183051324f595f27094c1db71bc6f80730` | `23ab6f2b976070ab11c06802b481fc220f8ebbe2` |  | Record v2.0.0 release verification, privacy audit and current state |
| `46844c830b30df1b589f3dbd791241b800ef6988` | `7bcaf8b58811b97d6c6b94e7a54720893fd9a99b` | `main`, `v2-planning`, `tag v2.0.0` | Correct blob reachability in the v2.0.0 privacy audit |
| `b9bb5555e305b557e896d5944968426cf4aebe97` | `cec4e32006947f53368a6506d2b5cbdad1c3f95d` |  | Propose web interface (OpenSpec change add-web-interface) |
| `f81b380c0c1a9ca003bf9b8f1a86651cc0ca4201` | `2bbcdcdcb06de2d618b70b5a42cf5e3edb3f514d` |  | Baseline WB1: web slice W-S1 (add-web-adapter) |
| `d8688e6c6fc4e3b5d6e5953472e68690d04e822c` | `3c01f508bd54b134bd18c049ec427ed3ac959e79` |  | Baseline WB1: report why the web stage could not run (F6) |
| `6fe49e8ea2271572dde510e9074adfe755474810` | `70320f2ef239c139d9e7915a46efec31f9d69cb1` | `tag w-s1-run1-attempt1` | factory: attempt 1 |
| `670e19d7cd3a3a70cd2bcf469c6cef75516d1bcc` | `03604ec3ceb99a7170567f3cafdae8dcc6b82875` | `tag w-s1-run1-attempt2` | factory: attempt 2 |
| `2c4d3d5ba1103769d8a4730bab8202dc81fa9d7c` | `167da83f18bed048ce74f396118da5337eaaca43` | `factory/2026-12-28T14-47-55-208Z`, `tag w-s1-run1-attempt3` | factory: attempt 3 |
| `f258d468fd7398f970fc37de9a1eab0706401118` | `17049a74ee5444b588e7c447f27431a69d5dcc43` |  | Evidence: W-S1 factory run 2026-12-28T14-47-55-208Z (ATTEMPTS_EXHAUSTED) |
| `94668d77ae21ba5f9fd0a27f7b3d340662048202` | `95103ae66971ef61007eaa6b6b415bb0561a2976` |  | Baseline WB1': W-S1 regression cases after run 1 review findings |
| `4e5ea4ebcc62075ccca5f2a851b4d435b19f402d` | `7d90fab2449da789b413005706edc6b9be90d3e9` | `tag w-s1-run2-attempt1` | factory: attempt 1 |
| `87d0bb3f7a5e6d8425829be569b2158263af7b2a` | `c09b661fb53fea19768b611eac262ca9d92975b5` | `tag w-s1-run2-attempt2` | factory: attempt 2 |
| `ab3ed7e702e961120ed14f5d73dbf05fbb852010` | `397f15455e0b1bfa32e4572c424771e120fe2bcf` | `factory/2026-12-28T15-37-28-391Z`, `tag w-s1-run2-attempt3` | factory: attempt 3 |
| `1fffd56c166478fc7b6f430c94e020d0eab3d692` | `8bd5372f8d2bba83f71018c9b6ea97a6a3474e84` | `web-ui-planning` | Evidence: W-S1 run 2 (ATTEMPTS_EXHAUSTED) and WB1' readiness |
| `70e6216462f14bfadd5ff4407980b9c33821feaa` | `5b21af5fbdcad89d30a9102f6744c43f54882a0b` |  | Submission package: v2.0.0 delivered, Web UI deferred |
| `f9145ddb443a6fcbd72c6a1a1609c3d50e62c18b` | `bc35d3a1e9cabc00fca227448eb92553b15ef3ce` |  | Dashboard presentation mode for the homework video |
| `d79e200d526ba45cd15f8ab51944a9ffcc6ce473` | `d2808148175082741cca2e7b02abca200eaa016b` | `submission` | Final submission: assessment, video script, publication SHA map support |

In this copy, `main` is the published submission plus one publication commit, which adds this map and the public README. The original `main` and `v2-planning` pointed at the release `46844c8`, which is tag `v2.0.0` here. The original `submission` and `web-ui-planning` branches are ancestors of `main`.
