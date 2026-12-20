# Remote state in S3 with native locking. The bucket name is passed at init time:
#   terraform init -backend-config=backend.hcl      (copy backend.hcl.example first)
terraform {
  backend "s3" {}
}
