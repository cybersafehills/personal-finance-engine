# Privacy and Data Protection Readiness Report

Engineering observations only. This is **not** legal advice and no compliance
is claimed. Scope: Rwanda first.

## Legal framework (needs counsel confirmation)

Law No. 058/2021 on the protection of personal data and privacy. The points
below come from secondary summaries; the official text could not be retrieved
during this assessment, so verify every item and article number:

- Controllers and processors register with the supervisory authority (NCSA).
- Personal data is stored in Rwanda unless the registration certificate
  authorises storage or transfer abroad.
- Breaches are notified to the authority within 48 hours; a fuller report is
  reported to follow within 72 hours.

Sources: [official text](https://rwandalii.org/akn/rw/act/law/2021/58/eng@2021-10-15/source.pdf) (not opened),
[Securiti overview](https://securiti.ai/rwanda-data-protection-law/),
[DLA Piper](https://www.dlapiperdataprotection.com/guide.pdf?c=RW).

## Gaps found in the repository

| Gap | Owner |
| --- | --- |
| Registration and offshore-storage authorisation cannot be verified from the repository; hosting is outside Rwanda (web region `lhr1`; database region unconfirmed) | Owner, counsel |
| The published policy covers the mobile app only; the web sign-up form has no link to a privacy notice or terms, and records no acceptance of them | Owner, counsel, then engineering |
| Policy names hosting and push providers only. Code also sends email through Resend, and can send report facts and bill documents to AI providers when configured | Engineering + counsel: confirm production configuration, then correct the text |
| Account deletion and erasure are behind two flags; production values unchecked. Both app stores require in-app deletion | Infrastructure, owner |
| No written retention schedule or breach procedure | Owner (draft procedure in the operational report) |

## Present in code (partially verified)

Data export from settings, a 30-day deletion grace period, private storage with
short-lived links, request links that are not indexed or cached, and aggregate
operational health without customer identifiers.

Unverified: notification text on lock screens, log contents, admin access
logging completeness.
