variable "name_prefix" {
  type = string
}

variable "ssm_parameter_arns" {
  type        = list(string)
  description = "ARNs of the SSM parameters the task reads"
}

variable "uploads_bucket_arn" {
  type = string
}
