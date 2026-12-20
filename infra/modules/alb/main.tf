# Application Load Balancer, only reachable from CloudFront, plus the security groups.
#   internet -> CloudFront -> ALB (port 80) -> ECS task (port 3000)
data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# The prefix list covers every CloudFront customer, so CloudFront also sends this secret header.
# The ALB forwards only requests that carry it.
resource "random_password" "origin_secret" {
  length  = 40
  special = false
}

# ---- security groups ----
resource "aws_security_group" "alb" {
  name_prefix = "${var.name_prefix}-alb-"
  description = "ALB: HTTP from CloudFront only"
  vpc_id      = var.vpc_id

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_security_group" "task" {
  #checkov:skip=CKV2_AWS_5:False positive: attached to the ECS service in the ecs module
  name_prefix = "${var.name_prefix}-task-"
  description = "ECS task: app port from the ALB only"
  vpc_id      = var.vpc_id

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "alb_from_cloudfront" {
  #checkov:skip=CKV_AWS_260:Source is the CloudFront managed prefix list, not 0.0.0.0/0
  security_group_id = aws_security_group.alb.id
  description       = "HTTP from CloudFront"
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cloudfront.id
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "alb_to_task" {
  security_group_id            = aws_security_group.alb.id
  description                  = "App port to the task"
  referenced_security_group_id = aws_security_group.task.id
  from_port                    = var.container_port
  to_port                      = var.container_port
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "task_from_alb" {
  security_group_id            = aws_security_group.task.id
  description                  = "App port from the ALB"
  referenced_security_group_id = aws_security_group.alb.id
  from_port                    = var.container_port
  to_port                      = var.container_port
  ip_protocol                  = "tcp"
}

# Outbound from the task: only what the app needs
resource "aws_vpc_security_group_egress_rule" "task_https" {
  security_group_id = aws_security_group.task.id
  description       = "HTTPS: AWS APIs, Arcjet"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "task_mongodb" {
  security_group_id = aws_security_group.task.id
  description       = "MongoDB Atlas"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 27017
  to_port           = 27017
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "task_redis" {
  security_group_id = aws_security_group.task.id
  description       = "Upstash Redis (TLS)"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 6379
  to_port           = 6379
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "task_dns_udp" {
  security_group_id = aws_security_group.task.id
  description       = "DNS (VPC resolver)"
  cidr_ipv4         = var.vpc_cidr
  from_port         = 53
  to_port           = 53
  ip_protocol       = "udp"
}

resource "aws_vpc_security_group_egress_rule" "task_dns_tcp" {
  security_group_id = aws_security_group.task.id
  description       = "DNS over TCP (VPC resolver)"
  cidr_ipv4         = var.vpc_cidr
  from_port         = 53
  to_port           = 53
  ip_protocol       = "tcp"
}

# ---- load balancer ----
resource "aws_lb" "this" {
  #checkov:skip=CKV_AWS_150:The demo stack is destroyed after use; protection would block terraform destroy
  #checkov:skip=CKV_AWS_91:Access logs need an S3 bucket and add cost
  #checkov:skip=CKV2_AWS_28:WAF is paid; Arcjet protects the app and the ALB only accepts CloudFront
  #checkov:skip=CKV2_AWS_20:TLS ends at CloudFront (no custom domain); the ALB only accepts CloudFront traffic
  name                       = "${var.name_prefix}-alb"
  load_balancer_type         = "application"
  internal                   = false
  security_groups            = [aws_security_group.alb.id]
  subnets                    = var.public_subnet_ids
  drop_invalid_header_fields = true
  enable_deletion_protection = false # the demo is destroyed after use
  idle_timeout               = 60
}

resource "aws_lb_target_group" "app" {
  #checkov:skip=CKV_AWS_378:CloudFront to ALB uses HTTP inside the AWS network; see the listener
  name                 = "${var.name_prefix}-tg"
  port                 = var.container_port
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "ip" # required for Fargate (awsvpc)
  deregistration_delay = 30

  health_check {
    path                = var.health_check_path
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  # Socket.io long-polling needs the same task for a whole session
  stickiness {
    type            = "lb_cookie"
    enabled         = true
    cookie_duration = 86400
  }
}

# Default: refuse. Only requests carrying the CloudFront secret header are forwarded.
resource "aws_lb_listener" "http" {
  #checkov:skip=CKV_AWS_2:TLS ends at CloudFront; the ALB only accepts CloudFront traffic with a secret header
  #checkov:skip=CKV_AWS_103:No TLS listener: see CKV_AWS_2
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "Forbidden"
      status_code  = "403"
    }
  }
}

resource "aws_lb_listener_rule" "from_cloudfront" {
  listener_arn = aws_lb_listener.http.arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }

  condition {
    http_header {
      http_header_name = "X-Origin-Verify"
      values           = [random_password.origin_secret.result]
    }
  }
}
