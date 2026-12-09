# Specko GitHub account (required)

Do **not** use the SonOfUri account. Specko needs your dedicated GitHub user.

## 1. Log in as the Specko account

In a Cursor terminal from this repo:

```powershell
gh auth login
```

- GitHub.com  
- HTTPS  
- Login with browser (or paste a PAT with `repo` scope)  
- Choose the **Specko** account (not SonOfUri)

Confirm:

```powershell
gh api user --jq .login
```

## 2. Create the public repo

```powershell
gh repo create specko-ai --public --source=. --remote=origin --push
```

If the empty repo already exists on that account:

```powershell
git remote add origin https://github.com/<YOUR_SPECKO_USER>/specko-ai.git
git push -u origin main
```

## 3. Delete the mistaken SonOfUri repo

In the browser (needs `delete_repo` scope):  
https://github.com/SonOfUri/specko-ai → Settings → Delete repository  

Or:

```powershell
gh auth login   # as SonOfUri briefly if needed
gh auth refresh -h github.com -s delete_repo
gh repo delete SonOfUri/specko-ai --yes
gh auth logout
gh auth login   # back to Specko
```
