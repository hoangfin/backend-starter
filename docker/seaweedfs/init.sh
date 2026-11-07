#!/bin/sh
set -eu

ready_file=/tmp/seaweedfs-initialized
rm -f "$ready_file"

: "${S3_BUCKET:?S3_BUCKET is required}"

case "$S3_BUCKET" in
  .|..|*[!a-z0-9.-]*)
    printf 'Invalid S3_BUCKET: expected a lowercase S3 bucket name\n' >&2
    exit 1
    ;;
esac

readiness_deadline=$(( $(date +%s) + 60 ))

until curl -fsS --max-time 2 http://127.0.0.1:9333/cluster/status >/dev/null 2>&1 \
  && curl -fsS --max-time 2 http://127.0.0.1:8888/ >/dev/null 2>&1 \
  && [ "$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:8333/)" = "403" ]; do
  if [ "$(date +%s)" -ge "$readiness_deadline" ]; then
    printf 'Timed out waiting for the SeaweedFS endpoints\n' >&2
    exit 1
  fi

  sleep 1
done

bucket_status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' \
  "http://127.0.0.1:8888/buckets/$S3_BUCKET/")

case "$bucket_status" in
  200) ;;
  404)
    /usr/bin/weed shell -master=localhost:9333 -filer=localhost:8888 <<EOF
s3.bucket.create -name=$S3_BUCKET
EOF
    ;;
  *)
    printf 'Failed to check the development bucket (HTTP %s)\n' "$bucket_status" >&2
    exit 1
    ;;
esac

cat > /tmp/seaweedfs-public-read-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:GetObject"],
    "Resource": ["arn:aws:s3:::$S3_BUCKET/public/*"]
  }]
}
EOF

/usr/bin/weed shell -master=localhost:9333 -filer=localhost:8888 <<EOF
s3.policy -put -name=local-public-$S3_BUCKET -file=/tmp/seaweedfs-public-read-policy.json
s3.configure -user=anonymous -policies=local-public-$S3_BUCKET -apply
EOF

touch "$ready_file"

printf 'Development SeaweedFS bucket %s is ready\n' "$S3_BUCKET"
