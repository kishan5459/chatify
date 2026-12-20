output "arns" {
  description = "Parameter ARNs by name"
  value       = { for name, p in aws_ssm_parameter.secret : name => p.arn }
}

output "names" {
  value = { for name, p in aws_ssm_parameter.secret : name => p.name }
}
