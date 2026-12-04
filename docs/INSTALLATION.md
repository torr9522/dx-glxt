# Installation

DX-GLXT v1.3.10 uses a CI Artifact-only production model. Production hosts run
the application; they do not build it. Examples use only the fictional host
`dx-glxt.example.com`.

## Minimal production prerequisites

- Debian 12 x86_64 with CPython 3.11 and `python3-venv`.
- systemd and Caddy (or an equivalent existing TLS proxy).
- CA certificates and a tool capable of downloading the release.
- `gh` is deployment-time only when provenance is verified on the host; it is
  not an application runtime dependency.

Do not install Node.js, npm, Playwright, TypeScript, Vite, pytest,
`build-essential` or Rust on a production host. Git is not needed to install a
release artifact.

## Obtain and verify the release

Download both files emitted by the tagged GitHub Actions run:

```text
dx-glxt-vX.Y.Z-linux-amd64.tar.gz
dx-glxt-vX.Y.Z-linux-amd64.tar.gz.sha256
```

Verify the detached digest, then verify GitHub's artifact attestation against
the only authorized repository:

```bash
sha256sum -c dx-glxt-vX.Y.Z-linux-amd64.tar.gz.sha256
gh attestation verify dx-glxt-vX.Y.Z-linux-amd64.tar.gz \
  --repo torr9522/dx-glxt \
  --signer-workflow torr9522/dx-glxt/.github/workflows/ci.yml \
  --source-digest EXPECTED_COMMIT_SHA \
  --source-ref refs/tags/release/vX.Y.Z \
  --deny-self-hosted-runners
```

The attestation verifies workflow identity and source Commit. The detached
digest protects transfer to the host. After extraction,
`install/verify-artifact.sh` checks every embedded file, the runtime lock and
all wheel hashes. None of these checks may be skipped.

## Configure runtime assets

Extract the archive under a root-controlled staging directory. Create
`/etc/lineatlas.env` from `config/lineatlas.env.example`, keep it mode 0600,
and restore the authorized databases and Fernet key separately. The artifact
never contains real data, secrets, host names or addresses.

```bash
sudo install -o root -g root -m 0600 lineatlas.env /etc/lineatlas.env
sudo ./install/install-units.sh "$PWD"
sudo ./install/deploy-release.sh "$PWD"
```

`install-runtime.sh` creates `/opt/lineatlas/venv` directly at its final path
and uses only:

```text
pip --no-index --find-links wheelhouse --require-hashes --only-binary=:all:
```

It never contacts PyPI and never compiles a source distribution. Do not create
a venv elsewhere and move it; console-script shebangs contain absolute paths.

## Proxy and backups

Add only the dedicated site block based on `deploy/Caddyfile` to the host's
private Caddy configuration. Do not replace unrelated sites. Enable the timer
after the first verified application start and execute one isolated restore
drill before relying on it:

```bash
sudo systemctl enable --now lineatlas-backup.timer
```

## Final checks

- `/api/health` reports the artifact version.
- The service uses `/opt/lineatlas/current/backend` and the stable final venv.
- Line schema is 7; accounting schema is 5.
- Both integrity checks are `ok`; both foreign-key checks return zero rows.
- Historical encrypted passwords decrypt with the restored Fernet key.
- No Node/npm/build tools exist because of this installation.
- No sustained D-state, abnormal I/O PSI, EXT4 error or restart loop appears.
