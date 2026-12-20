variable "name_prefix" {
  type = string
}

variable "site_bucket" {
  type = object({ id = string, arn = string, domain = string })
}

variable "uploads_bucket" {
  type = object({ id = string, arn = string, domain = string })
}

variable "alb_dns_name" {
  type = string
}

variable "origin_secret" {
  type      = string
  sensitive = true
}
