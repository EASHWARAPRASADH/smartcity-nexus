#!/bin/bash
# Deploy Smart City Nexus to AWS

set -e

echo "🚀 Deploying Smart City Nexus to AWS..."

# Configuration
AWS_REGION="${AWS_REGION:-us-east-1}"
EC2_INSTANCE_TYPE="t2.micro"
KEY_NAME="smart-city-nexus-deployer"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${YELLOW}Step 1: Building backend Docker image...${NC}"
cd server
npm run build
docker build -t smart-city-api:latest .
cd ..

echo -e "${YELLOW}Step 2: Building frontend...${NC}"
npm run build

echo -e "${YELLOW}Step 3: Setting up Terraform...${NC}"
cd terraform
terraform init

# Check if infrastructure exists
if terraform state list | grep -q "aws_instance.backend"; then
  echo -e "${YELLOW}Infrastructure exists, updating...${NC}"
  terraform apply -auto-approve
else
  echo -e "${YELLOW}Creating new infrastructure...${NC}"
  terraform apply -auto-approve
fi

# Get outputs
BACKEND_IP=$(terraform output -raw backend_public_ip)
S3_BUCKET=$(terraform output -raw frontend_s3_bucket)
FRONTEND_URL=$(terraform output -raw frontend_website_url)
CLOUDFRONT_URL=$(terraform output -raw cloudfront_url)

cd ..

echo -e "${YELLOW}Step 4: Deploying backend to EC2...${NC}"
# Save backend IP for SSH
echo "$BACKEND_IP" > .backend-ip

# Copy deployment files to EC2
scp -o StrictHostKeyChecking=no -i ~/.ssh/id_rsa \
  docker-compose.yml \
  server/package*.json \
  server/dist/ \
  server/models/ \
  ec2-user@$BACKEND_IP:~/app/

# SSH and start services
ssh -o StrictHostKeyChecking=no -i ~/.ssh/id_rsa ec2-user@$BACKEND_IP << 'EOF'
  cd ~/app
  docker-compose up -d
  echo "Backend deployed!"
EOF

echo -e "${YELLOW}Step 5: Deploying frontend to S3...${NC}"
aws s3 sync dist/ s3://$S3_BUCKET/ --delete

echo -e "${GREEN}✅ Deployment complete!${NC}"
echo ""
echo "Backend API: http://$BACKEND_IP:3001"
echo "Frontend (S3): $FRONTEND_URL"
echo "Frontend (CloudFront): $CLOUDFRONT_URL"
echo ""
echo "Test the API:"
echo "  curl http://$BACKEND_IP:3001/health"
