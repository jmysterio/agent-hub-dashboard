# The updater signing key: one-time setup

**Only needed once the "Windows app updates itself" story is built** (`docs/requirements/features/app-updates-itself.feature`). Until then, skip this page.

## What this is, in plain words

When the app updates itself, it needs proof that the update really came from you and not from someone pretending to be you. That proof is a pair of keys:

- **The private key** stays secret. GitHub uses it to stamp each new installer. Think of it as your signature.
- **The public key** is not secret. It goes inside the app, so the app can check the stamp. Jesse puts it in the app when he builds the story. You just hand it over.

**Why only you can do this:** the private key and its password are secrets. They go straight from your PC into GitHub's locked secrets box, where nobody (Claude included) can read them back. Never paste the private key or the password into a chat, an email, an issue or a file in the repo.

**Don't lose it.** If the private key is lost, the app you already installed can never take another update. You'd have to uninstall it and install a fresh copy by hand. That's why step 5 makes a backup.

You install nothing new. The tool that makes the keys is already in the repo (it came with `pnpm install`).

## Steps (about 10 minutes, in PowerShell)

### 1. Open PowerShell in the repo folder

Open PowerShell and go to your copy of the dashboard repo, for example:

```powershell
cd ~\Documents\Repositories\agent-hub-dashboard
```

(If your folder is somewhere else, use that path.)

### 2. Make the keys

```powershell
pnpm tauri signer generate -w "$env:USERPROFILE\.tauri\neon-ops.key"
```

It asks for a **password** twice. Pick a strong one and write it in your password manager now. Nothing shows on screen while you type; that's normal.

It makes two files in the `.tauri` folder in your user folder (`C:\Users\<you>\.tauri\`):

| File | What it is | Secret? |
|---|---|---|
| `neon-ops.key` | the private key | **Yes.** Never share it. |
| `neon-ops.key.pub` | the public key | No. Jesse needs it. |

If it says the file already exists, stop: you've done this before, and making a new key would break updates for the app you already have. Ask Claude what to do.

### 3. Save the two secrets in GitHub

Pick **one** of these two ways. Both end the same.

**Way A: from PowerShell (fastest, if `gh` is set up on your PC).** Check with `gh auth status`. If it says you're logged in, run these two lines one at a time:

```powershell
Get-Content -Raw "$env:USERPROFILE\.tauri\neon-ops.key" | gh secret set TAURI_SIGNING_PRIVATE_KEY --repo jmysterio/agent-hub-dashboard
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo jmysterio/agent-hub-dashboard
```

The first line sends the private key file straight into the secret, so it never shows on screen. The second asks you to type the password (it stays hidden). Done; go to step 4.

**Way B: on the GitHub website.**

1. Copy the private key without showing it on screen:
   ```powershell
   Get-Content -Raw "$env:USERPROFILE\.tauri\neon-ops.key" | Set-Clipboard
   ```
2. Open https://github.com/jmysterio/agent-hub-dashboard, then **Settings** > **Secrets and variables** > **Actions** > **New repository secret**.
3. **Name:** `TAURI_SIGNING_PRIVATE_KEY`. **Secret:** paste (Ctrl+V). Click **Add secret**.
4. Click **New repository secret** again. **Name:** `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. **Secret:** type the password from step 2. Click **Add secret**.
5. Clear the clipboard so the key isn't left there:
   ```powershell
   Set-Clipboard -Value " "
   ```

The names must match exactly, capital letters and underscores included.

### 4. Hand over the public key

The public key is safe to share. Show it:

```powershell
Get-Content "$env:USERPROFILE\.tauri\neon-ops.key.pub"
```

Copy the text it prints and send it to Claude in the chat, or paste it as a comment on the auto-update story's pull request. Jesse puts it in `src-tauri/tauri.conf.json`. (This is the one key that's fine to paste anywhere.)

### 5. Back up the private key

Keep a copy of `neon-ops.key` and its password somewhere safe that isn't this PC, for example as a file attachment plus a note in your password manager. GitHub won't ever show the secret back to you, so this copy is the only way to rebuild it.

### 6. Check it worked

On https://github.com/jmysterio/agent-hub-dashboard/settings/secrets/actions you should see both names listed:

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

GitHub shows only the names, never the values. That's expected.

## If something goes wrong

- **"pnpm is not recognized":** run `corepack enable` once, then step 2 again.
- **"tauri is not a command" or "signer" errors:** run `pnpm install` in the repo folder, then step 2 again.
- **You think the private key leaked** (pasted somewhere by mistake): tell Claude. You'll make a new pair, save the new secrets, and reinstall the app once by hand.
