variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "project" {
  type    = string
  default = "chatify"
}

variable "environment" {
  type    = string
  default = "prod"
}

variable "image_tag" {
  type        = string
  description = "Image tag in ECR, normally the git commit SHA"
}

variable "alarm_email" {
  type        = string
  description = "Where CloudWatch alarms are sent"
}

variable "github_repo" {
  type        = string
  description = "owner/repo allowed to deploy through OIDC"
  default     = "kishan5459/chatify"
}

variable "create_github_oidc_provider" {
  type        = bool
  default     = true
  description = "Set false if this account already has a GitHub OIDC provider"
}

variable "desired_count" {
  type    = number
  default = 1
}
