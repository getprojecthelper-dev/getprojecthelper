# Turning on GitHub publishing

Until steps 1 to 3 are done and the site is published, students can look around Project tools > GitHub
but **Push to GitHub** stays off, and the GitHub button in the code editor stays hidden.

## 1. Add the database table

Done: Lovable added it on 28 December 2026 (`0030_apply_project_github_repos.sql`). The table
remembers which repository each project was published to. It holds no GitHub access.

Still to add: `0031_github_pushed_files.sql`, one column that remembers a fingerprint of each pushed
file. Until then pushing works, but the changed files are worked out from their save dates, and the
README is always listed.

## 2. Register the site with GitHub

In GitHub, open Settings, Developer settings, OAuth Apps, New OAuth App:

| Field                      | Value                                                   |
| -------------------------- | ------------------------------------------------------- |
| Application name           | GetProjectHelper                                        |
| Homepage URL               | https://getprojecthelper.com                            |
| Authorization callback URL | https://getprojecthelper.com/api/public/github-callback |

Create it, then generate a client secret. GitHub shows the secret only once.

Use the address without `www`. The site redirects `www` there, and students must return to the same
address they started from or they will look signed out.

## 3. Add the two secrets in Lovable

- `GITHUB_OAUTH_CLIENT_ID`
- `GITHUB_OAUTH_CLIENT_SECRET`

Never put the client secret in chat, in the code or in a `.env` file that is committed.

## 4. Try it

Publish the site, open **GitHub** under Project tools, choose a project and push it. Then edit a
file in the code editor, save it and push again. The second time should add a commit to the same repository.

## How it behaves

- Students sign in on GitHub for each publish. The access is used once and then cancelled.
- On the build page, the GitHub button saves open edits and opens a pop-up with only the files that
  changed since the last push. Sign-in happens in a small window, which closes by itself. If the
  browser blocks that window, the sign-in uses the whole page instead.
- A public repository asks for access to public repositories only. A private one needs GitHub's
  wider access, because GitHub offers nothing smaller for this kind of app.
- `.env` files, private key files and GitHub workflow files are left out.
- Students choose which files to send, the repository name, its description, who can see it and the
  commit message.
- Every push has a tidy structure (`src/lib/repo-files.ts`): a README and a `.gitignore` are added
  when they are missing, and empty folders get a `.gitkeep` because Git drops them otherwise.
- The README keeps the student's own text and adds the parts it lacks: problem, solution, objectives,
  tools, dataset, setup, how to run, file tree, progress, requirements, experiments, tests, findings
  and references. They come from the student's work in the app (`src/lib/readme-details.ts`).
  **Preview README** shows the exact result.
- Budget, stakeholders, risks, status reports and mentor chats never go into the README.
- Every file starts ticked. A notice offers to leave out files without code yet, and instructions saved as a file by mistake are left out.
- A file that seems to contain a real key or password can't be chosen.
- Updates never delete files that a student added on GitHub.
- Publishing uses no AI credits and works for completed projects.
