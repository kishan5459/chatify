variable "name_prefix" {
  type = string
}

variable "github_repo" {
  type        = string
  description = "owner/repo that may assume the role"
}

variable "create_provider" {
  type        = bool
  default     = true
  description = "Set false if the account already has the GitHub OIDC provider"
}

variable "ecr_repository_arn" {
  type = string
}

variable "ecs_service_arn" {
  type = string
}

variable "task_role_arns" {
  type = list(string)
}

variable "site_bucket_arn" {
  type = string
}

variable "distribution_arn" {
  type = string
}
