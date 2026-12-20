# Free HTTPS certificate for the site's domain, validated with a DNS record.
# The DNS zone lives at the domain registrar, so Terraform cannot create the record itself:
# it prints the record to add (output "validation_records") and then waits until AWS sees it.
resource "aws_acm_certificate" "this" {
  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "this" {
  certificate_arn = aws_acm_certificate.this.arn

  timeouts {
    create = "30m"
  }
}
