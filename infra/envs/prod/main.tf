provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

locals {
  name_prefix = "${var.project}-${var.environment}"

  # Environment variable name -> SSM parameter. Values are set by hand, see ssm module.
  secret_names = ["JWT_SECRET", "MONGO_URI", "REDIS_URL", "ARCJET_KEY"]
}

module "network" {
  source      = "../../modules/network"
  name_prefix = local.name_prefix
}

module "ecr" {
  source = "../../modules/ecr"
  name   = var.project
}

module "ssm" {
  source          = "../../modules/ssm"
  project         = var.project
  environment     = var.environment
  parameter_names = local.secret_names
}

module "storage" {
  source      = "../../modules/storage"
  name_prefix = local.name_prefix
}

module "iam" {
  source             = "../../modules/iam"
  name_prefix        = local.name_prefix
  ssm_parameter_arns = values(module.ssm.arns)
  uploads_bucket_arn = module.storage.buckets["uploads"].arn

  # AWS creates the managed aws/ssm key when the first SecureString parameter is made;
  # the iam module looks that key up, so it must wait for the parameters.
  depends_on = [module.ssm]
}

module "alb" {
  source            = "../../modules/alb"
  name_prefix       = local.name_prefix
  vpc_id            = module.network.vpc_id
  vpc_cidr          = module.network.vpc_cidr
  public_subnet_ids = module.network.public_subnet_ids
}

module "cdn" {
  source         = "../../modules/cdn"
  name_prefix    = local.name_prefix
  site_bucket    = module.storage.buckets["site"]
  uploads_bucket = module.storage.buckets["uploads"]
  alb_dns_name   = module.alb.dns_name
  origin_secret  = module.alb.origin_secret
}

module "ecs" {
  source = "../../modules/ecs"

  project                = var.project
  name_prefix            = local.name_prefix
  image_repository_url   = module.ecr.repository_url
  image_tag              = var.image_tag
  desired_count          = var.desired_count
  execution_role_arn     = module.iam.execution_role_arn
  task_role_arn          = module.iam.task_role_arn
  subnet_ids             = module.network.public_subnet_ids
  task_security_group_id = module.alb.task_security_group_id
  target_group_arn       = module.alb.target_group_arn
  uploads_bucket         = module.storage.buckets["uploads"].id
  public_domain          = module.cdn.domain_name
  secret_arns            = module.ssm.arns

  depends_on = [module.alb]
}

module "observability" {
  source                  = "../../modules/observability"
  name_prefix             = local.name_prefix
  alarm_email             = var.alarm_email
  cluster_name            = module.ecs.cluster_name
  service_name            = module.ecs.service_name
  alb_arn_suffix          = module.alb.arn_suffix
  target_group_arn_suffix = module.alb.target_group_arn_suffix
}

module "github_oidc" {
  source             = "../../modules/github_oidc"
  name_prefix        = local.name_prefix
  github_repo        = var.github_repo
  create_provider    = var.create_github_oidc_provider
  ecr_repository_arn = module.ecr.repository_arn
  ecs_service_arn    = module.ecs.service_arn
  task_role_arns     = [module.iam.execution_role_arn, module.iam.task_role_arn]
  site_bucket_arn    = module.storage.buckets["site"].arn
  distribution_arn   = module.cdn.distribution_arn
}
