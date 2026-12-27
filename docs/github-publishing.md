# Turning on GitHub publishing

The GitHub button stays hidden from students until steps 1 to 3 are done and the site is published.

## 1. Add the database table

Ask Lovable to apply `drizzle/migrations/0029_project_github_repos.sql`. It adds one table that
remembers which repository each project was published to. It holds no GitHub access.

## 2. Register the site with GitHub

In GitHub, open Settings, Developer settings, OAuth Apps, New OAuth App:

| Field                      | Value                                                       |
| -------------------------- | ----------------------------------------------------------- |
| Application name           | GetProjectHelper                                            |
| Homepage URL               | https://www.getprojecthelper.com                            |
| Authorization callback URL | https://www.getprojecthelper.com/api/public/github-callback |

Create it, then generate a client secret. GitHub shows the secret only once.

Students must use the same address as the callback, including `www`, or they will look signed out
when GitHub sends them back.

## 3. Add the two secrets in Lovable

- `GITHUB_OAUTH_CLIENT_ID`
- `GITHUB_OAUTH_CLIENT_SECRET`

Never put the client secret in chat, in the code or in a `.env` file that is committed.

## 4. Try it

Publish the site, open a code project, choose **GitHub** in the code editor and publish it. Then
edit a file, save it and publish again. The second time should add a commit to the same repository.

## How it behaves

- Students sign in on GitHub for each publish. The access is used once and then cancelled.
- A public repository asks for access to public repositories only. A private one needs GitHub's
  wider access, because GitHub offers nothing smaller for this kind of app.
- `.env` files, private key files and GitHub workflow files are left out.
- Publishing stops if a file seems to contain a real key or password.
- Updates never delete files that a student added on GitHub.
- Publishing uses no AI credits and works for completed projects.
