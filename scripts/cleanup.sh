#!/usr/bin/env bash
set -euo pipefail

STACK_NAME="${STACK_NAME:-frostguard-prod}"
REGION="${AWS_REGION:-ap-south-1}"

if ! command -v aws >/dev/null 2>&1; then
  echo "Error: AWS CLI ('aws') is not installed."
  exit 1
fi

echo "Deleting CloudFormation stack '${STACK_NAME}' in region '${REGION}'..."
echo "Note: Non-empty S3 buckets must be emptied manually before deletion completes."
aws cloudformation delete-stack --stack-name "${STACK_NAME}" --region "${REGION}"
aws cloudformation wait stack-delete-complete --stack-name "${STACK_NAME}" --region "${REGION}"
echo "Stack '${STACK_NAME}' deleted."
