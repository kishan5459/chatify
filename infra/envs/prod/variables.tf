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

variable "domain_name" {
  type        = string
  description = "Address of the site, e.g. chatify.example.com. The DNS records are created at your registrar."

  validation {
    condition     = can(regex("^([a-z0-9-]+\\.)+[a-z]{2,}$", var.domain_name))
    error_message = "domain_name must be a lowercase domain such as chatify.example.com."
  }
}

variable "alb_allowed_cidrs" {
  type        = list(string)
  default     = ["0.0.0.0/0"]
  description = "Addresses allowed to reach the site. Use [\"<your-ip>/32\"] to keep a demo private."
}
