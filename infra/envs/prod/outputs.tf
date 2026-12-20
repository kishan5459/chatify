output "site_url" {
  value = "https://${module.cdn.domain_name}"
}

output "cloudfront_distribution_id" {
  value = module.cdn.distribution_id
}

output "site_bucket" {
  value = module.storage.buckets["site"].id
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
