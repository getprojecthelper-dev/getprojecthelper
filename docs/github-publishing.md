# Turning on GitHub publishing

Until steps 1 to 3 are done and the site is published, students can look around Project tools > GitHub
but **Push to GitHub** stays off, and the GitHub button in the code editor stays hidden.

## 1. Add the database table

Done: Lovable added it on 28 December 2026 (`0030_apply_project_github_repos.sql`). The table
remembers which repository each project was published to. It holds no GitHub access.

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
- A public repository asks for access to public repositories only. A private one needs GitHub's
  wider access, because GitHub offers nothing smaller for this kind of app.
- `.env` files, private key files and GitHub workflow files are left out.
- Students choose which files to send, the repository name, its description, who can see it and the
  commit message.
- A file that seems to contain a real key or password can't be chosen.
- Updates never delete files that a student added on GitHub.
- Publishing uses no AI credits and works for completed projects.
