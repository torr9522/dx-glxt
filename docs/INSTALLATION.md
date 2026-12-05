# Installation

DX-GLXT v1.3.14 uses a CI Artifact-only production model. Production hosts run
the application; they do not build it. Examples use only the fictional host
`dx-glxt.example.com`.

## One-click installation

The public installer supports a clean Debian 12 amd64 host running systemd. DNS
must already point the requested hostname at the host. It installs missing
download/runtime packages, verifies the selected GitHub Release and its
attestation, installs the application and Caddy, obtains a certificate from the
explicitly selected ACME environment and leaves the first-administrator flow to
the web UI. It does not change firewall rules and does not enable scheduled
backups.

It is not a shared-host deployment tool. If the target already serves other
sites or has an established ingress proxy, do not run the installer, request
`--auto-reboot` or let DX-GLXT replace host-level infrastructure. Follow the
[shared-host migration](SHARED_HOST_MIGRATION.md) workflow and deploy only the
verified Runtime into isolated paths behind the existing proxy.

The required `--acme-environment` option prevents an installation from silently
choosing a certificate authority. Use `staging` for repeated installation,
reimage and acceptance cycles. It pins Caddy to Let's Encrypt's ACME Staging
directory; the resulting certificate is intentionally not trusted by browsers
or the system CA store. The installer permits that certificate only in its own
isolated HTTPS health check and never falls back to Production. Use
`production` only for the final retained host after DNS, ports and configuration
are verified and no more reimages are planned.

The installer updates Debian security metadata and installs the current
package upgrades plus the current `linux-image-amd64` kernel. Debian bugs
`#1154101` and `#1154108` affect the EXT4 write path in package `6.1.192-1`;
the minimum known fixed package baseline is `6.1.192-2`. The historical
validated package was `6.1.192-3`, but the installer does not pin that old
version: it requires the current official Debian 12 repository candidate to be
at least the fixed baseline. It stops if the running kernel cannot be mapped to
its Debian package, the repository candidate is older than the fixed baseline,
or the running package is still below that baseline. When a newer installed kernel must be booted,
`--auto-reboot` stores only validated non-secret arguments and any verified
candidate files in a root-only directory, checks the GRUB entry, enables a
one-shot resume unit and reboots. The unit repeats the platform and kernel gates
after boot, completes installation, then removes its unit, resume state and
temporary candidate files. An SSH disconnect during that reboot is expected.
The log records the Debian version, boot time, pre/post running kernels,
installed amd64/cloud kernel packages, package versions, reboot decision,
automatic resume result and explicit EXT4 gate result. No storage stress test is
part of installation.

Latest stable release:

```bash
apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl wget && \
  bash <(curl -fsSL https://github.com/torr9522/dx-glxt/releases/latest/download/install-dx-glxt.sh) \
  --domain dx-glxt.example.com --acme-environment production \
  --release latest --yes --auto-reboot
```

Pinned release (replace `vX.Y.Z` with an existing formal Release):

```bash
bash <(curl -fsSL https://github.com/torr9522/dx-glxt/releases/download/release/vX.Y.Z/install-dx-glxt.sh) \
  --domain dx-glxt.example.com --acme-environment production \
  --release vX.Y.Z --yes --auto-reboot
```

Hosts with wget but no curl can bootstrap curl first without bypassing TLS:

```bash
apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl wget && \
  bash <(wget -qO- https://github.com/torr9522/dx-glxt/releases/latest/download/install-dx-glxt.sh) \
  --domain dx-glxt.example.com --acme-environment production \
  --release latest --yes --auto-reboot
```

For a disposable candidate or repeated clean-install test, use the same command
with `--acme-environment staging`. Verify the certificate subject and Staging
issuer separately; `curl -k` may be used only for that isolated test endpoint.
Do not disable TLS verification system-wide or in application code.

Use `--help` to inspect the complete interface. Re-running against an existing
installation exits without replacing databases, the Fernet key, environment or
Caddy snippet. Use the documented upgrade or restore workflow for an existing
host.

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

## Proxy and manual backups

Add only the dedicated site block based on `deploy/Caddyfile` to the host's
private Caddy configuration. Do not replace unrelated sites. DX-GLXT does not
install or enable a scheduled backup timer by default. After the first verified
application start, run the bundled backup tool on demand and complete one
isolated restore drill:

```bash
sudo bash -c 'set -a; . /etc/lineatlas.env; set +a; \
  exec /opt/lineatlas/venv/bin/python /opt/lineatlas/current/install/sqlite_backup.py'
```

The maintenance shell loads the protected environment without printing it.
Every manual backup must preserve both database snapshots and the matching
Fernet recovery key. Create a final maintenance-window backup before migration
or restore. Do not add cron or a systemd timer unless a future operator
explicitly adopts and documents a different policy.

## Final checks

- `/api/health` reports the artifact version.
- The service uses `/opt/lineatlas/current/backend` and the stable final venv.
- Line schema is 7; accounting schema is 5.
- Both integrity checks are `ok`; both foreign-key checks return zero rows.
- Historical encrypted passwords decrypt with the restored Fernet key.
- `lineatlas-backup.timer` is neither enabled nor active, and there is no next
  scheduled DX-GLXT backup run.
- No Node/npm/build tools exist because of this installation.
- No sustained D-state, abnormal I/O PSI, EXT4 error or restart loop appears.
