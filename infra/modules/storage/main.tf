# Two private buckets: "site" (React build) and "uploads" (chat images).
# CloudFront reads them through Origin Access Control (policies live in the cdn module).
data "aws_caller_identity" "current" {}

locals {
  buckets = {
    site    = "${var.name_prefix}-site-${data.aws_caller_identity.current.account_id}"
    uploads = "${var.name_prefix}-uploads-${data.aws_caller_identity.current.account_id}"
  }
}

resource "aws_s3_bucket" "this" {
  #checkov:skip=CKV_AWS_18:Access logging not needed for a demo
  #checkov:skip=CKV_AWS_21:Versioning not needed: site is rebuilt by CI, uploads are immutable
  #checkov:skip=CKV_AWS_144:Cross-region replication not needed for a demo
  #checkov:skip=CKV_AWS_145:SSE-S3 is enough; a KMS key adds cost
  #checkov:skip=CKV2_AWS_62:No event notifications needed
  #checkov:skip=CKV2_AWS_6:False positive: the public access block is defined below with for_each
  #checkov:skip=CKV2_AWS_61:False positive: the lifecycle rule is defined below with for_each
  for_each = local.buckets

  bucket        = each.value
  force_destroy = true # lets terraform destroy empty them
}

resource "aws_s3_bucket_ownership_controls" "this" {
  for_each = aws_s3_bucket.this

  bucket = each.value.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "this" {
  for_each = aws_s3_bucket.this

  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = aws_s3_bucket.this

  bucket = each.value.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "this" {
  for_each = aws_s3_bucket.this

  bucket = each.value.id

  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}
