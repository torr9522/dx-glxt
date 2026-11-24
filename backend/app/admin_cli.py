import argparse
import getpass
import sys

from sqlalchemy import select

from .auth import password_hash
from .database import Base, SessionLocal, engine
from .models import User
from .seed import load_demo_data


def main() -> int:
    parser = argparse.ArgumentParser(description="LineAtlas administrator bootstrap")
    parser.add_argument("--username", default="admin")
    parser.add_argument("--password-file")
    parser.add_argument("--load-demo", action="store_true")
    args = parser.parse_args()
    Base.metadata.create_all(engine)
    if args.password_file:
        with open(args.password_file, encoding="utf-8") as handle:
            password = handle.read().strip()
    else:
        password = getpass.getpass("Administrator password: ")
    if len(password) < 12:
        print("Password must contain at least 12 characters", file=sys.stderr)
        return 2
    with SessionLocal() as db:
        if db.scalar(select(User).limit(1)):
            print("Administrator already exists", file=sys.stderr)
            return 3
        db.add(User(username=args.username, password_hash=password_hash.hash(password)))
        db.commit()
        if args.load_demo:
            counts = load_demo_data(db)
            print("Administrator created; DEMO data loaded: " + ", ".join(f"{k}={v}" for k, v in counts.items()))
        else:
            print("Administrator created; database remains empty")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
