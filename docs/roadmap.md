# Fork milestones

Each row needs separate approval and its own PR. Dependencies below describe intended sequencing.

| Milestone | Depends on | Scope and acceptance |
| --- | --- | --- |
| SR0 Foundations | Baseline 1.29.2 | Document architecture and workflow, isolate the installed desktop and disable release/update execution. Verify regressions and demonstrate side-by-side operation on Windows. |
| SR1 Position restrictions | Accepted SR0 | Persist explicit player/position exclusions within a confirmed career. Every automatic assignment honours them. Raw scores survive. See the SR1 specification. |
| SR2 Footedness (deferred indefinitely; optional) | SR1 eligibility | If separately approved in future, configure sided-foot preferences by role and position including conventional/inverted roles. Demonstrate that manual exclusions always win and missing foot data remains visible. Not a prerequisite for later milestones. |
| SR3 Combined Best XI | SR1 | Build a deduplicated squad/target pool. Squad acquisition cost is zero while observed value and applicable wages stay visible. Unknown target prices remain unknown. Verify feasible budgets and vacancies with the existing solver where possible. |
| SR4 Division-relative grades | SR0 scoring audit, suitable references | Show absolute ability alongside contextual grades. Disclose reference source, sample size, season, division, role and limitations. Insufficient evidence must be visible. |
| SR5 IP/OOP role scoring | SR1 eligibility | A tactical slot has separate in/out-of-possession positions, roles and explicit weighting. Verify both phases and provenance. Empirical coefficient claims require supporting research. |
| SR6 Recruitment, depth and promotion readiness | SR3, SR4, SR5 | Compare eligible cover, recruitment gains and readiness against declared target-division evidence. Show vacancies, uncertainty and reference quality. Define thresholds during milestone approval. |

Manual exclusions in SR1 are the immediate solution to unwanted positional recommendations, including those based on the manager's judgement of footedness. No automatic footedness policy is required for SR3–SR6. SR1 uses locally named careers and explicit per-import or per-scan association; restrictions persist by confirmed career, validated player UID and canonical position, with no automatic association for new data. See the [SR1 specification](milestones/sr1-position-restrictions.md).
