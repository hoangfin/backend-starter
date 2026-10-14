#!/bin/sh
# Creates the $S3_BUCKET bucket and lets anyone read objects under public/.
# Runs inside the SeaweedFS image, whose curl signs requests with SigV4.
set -eu

auth="aws:amz:${S3_REGION}:s3"
user="${AWS_ACCESS_KEY_ID}:${AWS_SECRET_ACCESS_KEY}"
bucket_url="${S3_ENDPOINT}/${S3_BUCKET}"

status=$(curl -s -o /dev/null -w '%{http_code}' --aws-sigv4 "$auth" --user "$user" -X PUT "$bucket_url")

case "$status" in
  200 | 409) ;;
  *) echo "Creating bucket ${S3_BUCKET} failed with HTTP ${status}" >&2; exit 1 ;;
esac

policy=$(cat <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": "*",
      "Action": ["s3:GetObject"],
      "Resource": ["arn:aws:s3:::${S3_BUCKET}/public/*"]
    }
  ]
}
JSON
)

curl -sS --fail-with-body --aws-sigv4 "$auth" --user "$user" -X PUT "${bucket_url}?policy" -H 'Content-Type: application/json' --data-binary "$policy"

echo "Bucket ${S3_BUCKET} is ready"
