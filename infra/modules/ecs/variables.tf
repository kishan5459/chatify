variable "project" {
  type = string
}

variable "name_prefix" {
  type = string
}

variable "image_repository_url" {
  type = string
}

variable "image_tag" {
  type = string
}

variable "cpu" {
  type    = number
  default = 256
}

variable "memory" {
  type    = number
  default = 512
}

variable "container_port" {
  type    = number
  default = 3000
}

variable "desired_count" {
  type    = number
  default = 1
}

variable "min_tasks" {
  type    = number
  default = 1
}

variable "max_tasks" {
  type    = number
  default = 2
}

variable "execution_role_arn" {
  type = string
}

variable "task_role_arn" {
  type = string
}

variable "subnet_ids" {
  type = list(string)
}

variable "task_security_group_id" {
  type = string
}

variable "target_group_arn" {
  type = string
}

variable "uploads_bucket" {
  type = string
}

variable "domain_name" {
  type        = string
  description = "Public address of the site, used as the allowed client URL"
}

variable "secret_arns" {
  type        = map(string)
  description = "Environment variable name to SSM parameter ARN"
}
