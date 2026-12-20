output "site_url" {
  value = "https://${var.domain_name}"
}

output "alb_dns_name" {
  description = "Create a CNAME record from the site address to this name"
  value       = module.alb.dns_name
}

output "certificate_validation_records" {
  description = "DNS records to add at the registrar so AWS can issue the certificate"
  value       = module.certificate.validation_records
}

output "uploads_bucket" {
  value = module.storage.buckets["uploads"].id
}

output "ecr_repository_url" {
  value = module.ecr.repository_url
}

output "ecs_cluster" {
  value = module.ecs.cluster_name
}

output "ecs_service" {
  value = module.ecs.service_name
}

output "log_group" {
  value = module.ecs.log_group_name
}

output "github_deploy_role_arn" {
  value = module.github_oidc.role_arn
}

output "ssm_parameter_names" {
  value = module.ssm.names
}
