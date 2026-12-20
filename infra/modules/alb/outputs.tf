output "dns_name" {
  value = aws_lb.this.dns_name
}

output "arn_suffix" {
  value = aws_lb.this.arn_suffix
}

output "listener_arn" {
  value = aws_lb_listener.http.arn
}

output "target_group_arn" {
  value = aws_lb_target_group.app.arn
}

output "target_group_arn_suffix" {
  value = aws_lb_target_group.app.arn_suffix
}

output "task_security_group_id" {
  value = aws_security_group.task.id
}

output "origin_secret" {
  description = "Secret header value CloudFront must send"
  value       = random_password.origin_secret.result
  sensitive   = true
}
