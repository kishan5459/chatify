# Runtime secrets. Terraform creates the parameters with a placeholder; the real values are set
# by hand (aws ssm put-parameter), so no secret ever appears in code, plans or state.
resource "aws_ssm_parameter" "secret" {
  #checkov:skip=CKV_AWS_337:The default aws/ssm key is used; a customer-managed key costs $1 a month
  for_each = toset(var.parameter_names)

  name        = "/${var.project}/${var.environment}/${each.key}"
  description = "${each.key} for ${var.project} (${var.environment})"
  type        = "SecureString"
  value       = "CHANGE_ME"

  lifecycle {
    ignore_changes = [value]
  }
}
