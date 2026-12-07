# Shared by the commit hooks: the only identity allowed in a commit is the
# committer's own global Git identity.
allowed_name=$(git config --global user.name)
allowed_email=$(git config --global user.email)

if [ -z "$allowed_name" ] || [ -z "$allowed_email" ]; then
  echo "Set the global Git identity (git config --global user.name / user.email) before committing." >&2
  exit 1
fi

lower() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

reject() {
  echo "Commit rejected: $1" >&2
  exit 1
}
