output "buckets" {
  description = "id, arn and regional domain name of each bucket (keys: site, uploads)"

  # Consumers attach bucket policies. S3 rejects overlapping changes to one bucket,
  # so they must wait until all bucket settings below are done.
  depends_on = [
    aws_s3_bucket_ownership_controls.this,
    aws_s3_bucket_public_access_block.this,
    aws_s3_bucket_server_side_encryption_configuration.this,
    aws_s3_bucket_lifecycle_configuration.this,
  ]

  value = {
    for key, b in aws_s3_bucket.this : key => {
      id     = b.id
      arn    = b.arn
      domain = b.bucket_regional_domain_name
    }
  }
}
