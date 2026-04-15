<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Smart City Nexus - Traffic & Pollution Simulation

Real-time smart city traffic simulation with ML-powered congestion prediction, deployed on AWS Free Tier.

## Features

- 🚗 Real-time traffic simulation with 100+ vehicles
- 🤖 ML model for traffic congestion prediction (TensorFlow.js)
- 📊 Real-time telemetry dashboards
- 🔐 JWT-based authentication
- 📡 REST APIs with audit logging
- ☁️ AWS deployment (Free Tier)

## Local Development

```bash
# Install dependencies
npm install
cd server && npm install

# Start backend API (port 3001)
cd server && npm run dev

# Start frontend (port 5173)
npm run dev
```

## AWS Deployment (Free Tier)

### Prerequisites

- AWS account (Free Tier eligible)
- Terraform >= 1.5
- Docker
- SSH key pair (`~/.ssh/id_rsa.pub`)

### 1. Configure AWS Credentials

```bash
aws configure
# Enter your AWS Access Key ID, Secret Access Key, and region (us-east-1)
```

### 2. Deploy Infrastructure

```bash
# Initialize Terraform
cd terraform
terraform init

# Review the plan
terraform plan

# Deploy (creates EC2, S3, CloudFront)
terraform apply -auto-approve
```

### 3. Deploy Application

```bash
# Build and deploy everything
./deploy.sh
```

This will:
- Build Docker image for backend
- Deploy backend to EC2 (t2.micro - free tier)
- Deploy frontend to S3
- Configure CloudFront CDN

### 4. Access Your App

After deployment, Terraform outputs:
- **Backend API**: `http://<EC2_IP>:3001`
- **Frontend (CloudFront)**: `https://<cloudfront_domain>`
- **Frontend (S3)**: `http://<s3_bucket>.s3-website...`

### Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   CloudFront │────▶│  S3 Bucket  │     │   EC2 t2    │
│    (CDN)     │     │  (Frontend) │     │   (Backend) │
└─────────────┘     └─────────────┘     │   Port 3001 │
                                         │  TensorFlow │
                                         │    Model    │
                                         └─────────────┘
```

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/auth/login` | POST | Get JWT token |
| `/api/predict` | POST | ML traffic prediction |
| `/api/telemetry` | POST | Submit sensor data |
| `/api/analytics/daily` | GET | Daily reports |
| `/api/audit` | GET | Access logs (admin) |
| `/api/model/train` | POST | Retrain ML model |

### Costs (Free Tier)

| Service | Free Tier Limit | Est. Monthly Cost |
|---------|-----------------|-------------------|
| EC2 t2.micro | 750 hrs/month | $0 |
| S3 | 5GB + 20k requests | $0 |
| CloudFront | 50GB data transfer | $0 |
| **Total** | | **$0** |

### CI/CD with GitHub Actions

Add these secrets to your GitHub repository:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `S3_BUCKET`
- `CLOUDFRONT_DISTRIBUTION_ID`

Push to `main` branch to trigger automatic deployment.

### Troubleshooting

**Backend not starting?**
```bash
ssh -i ~/.ssh/id_rsa ec2-user@<EC2_IP>
sudo docker logs <container_id>
```

**Frontend not updating?**
```bash
aws cloudfront create-invalidation --distribution-id <id> --paths "/*"
```

### Destroy Infrastructure

```bash
cd terraform
terraform destroy -auto-approve
```

## Assessment Compliance

✅ **Task 1**: Data collectors, ML model, token-based auth  
✅ **Task 2**: Real-time dashboards, daily reports, audit system  
✅ **Cloud Deploy**: AWS Free Tier (EC2 + S3 + CloudFront)

## License

MIT
