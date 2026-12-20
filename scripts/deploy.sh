#!/usr/bin/env bash
set -euo pipefail

STACK_NAME="${STACK_NAME:-frostguard-prod}"
REGION="${AWS_REGION:-ap-south-1}"
ALLOWED_ORIGIN="${ALLOWED_ORIGIN:-}"
INCLUDE_LOCALHOST_CORS="${INCLUDE_LOCALHOST_CORS:-false}"

if [ -z "${ALLOWED_ORIGIN}" ]; then
  echo "Error: Set ALLOWED_ORIGIN to your deployed HTTPS Amplify URL."
  echo "Example: ALLOWED_ORIGIN=https://main.d123456.amplifyapp.com ./scripts/deploy.sh"
  exit 1
fi

if [[ ! "${ALLOWED_ORIGIN}" =~ ^https:// ]]; then
  echo "Error: ALLOWED_ORIGIN must start with https://"
  exit 1
fi

if ! command -v sam >/dev/null 2>&1; then
  echo "Error: AWS SAM CLI ('sam') is not installed."
  echo "Install guide: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html"
  exit 1
fi

if ! command -v aws >/dev/null 2>&1; then
  echo "Error: AWS CLI ('aws') is not installed."
  exit 1
fi

echo "Running unit tests and frontend production build..."
npm test
npm run build

echo "Validating SAM template..."
sam validate --template-file template.yaml --region "${REGION}"

echo "Building SAM application (esbuild)..."
sam build --template-file template.yaml

echo "Deploying stack '${STACK_NAME}' to region '${REGION}'..."
sam deploy \
  --stack-name "${STACK_NAME}" \
  --region "${REGION}" \
  --capabilities CAPABILITY_IAM \
  --resolve-s3 \
  --parameter-overrides "Environment=prod AllowedOrigin=${ALLOWED_ORIGIN} IncludeLocalhostCors=${INCLUDE_LOCALHOST_CORS}"

echo "Deployment complete. Next steps:"
echo "1. Store optional upstream keys in SSM SecureString:"
echo "   aws ssm put-parameter --region ${REGION} --name /frostguard/waqi-api-token --type SecureString --value '<TOKEN>'"
echo "   aws ssm put-parameter --region ${REGION} --name /frostguard/datagov-api-key --type SecureString --value '<KEY>'"
echo "2. Copy stack outputs (ApiUrl, UserPoolId, UserPoolClientId, AwsRegion) into AWS Amplify Hosting env vars."
echo "3. Invoke frostguard-prod-aqi-ingest once to populate DynamoDB before demoing."
echo "4. Configure a \$5 AWS Budget alert in AWS Billing."
