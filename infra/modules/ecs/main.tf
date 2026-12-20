# ECS Fargate: cluster, task definition, service, log group and CPU-based auto scaling.
data "aws_region" "current" {}

resource "aws_ecs_cluster" "this" {
  #checkov:skip=CKV_AWS_65:Container Insights adds CloudWatch cost
  name = var.name_prefix

  setting {
    name  = "containerInsights"
    value = "disabled" # enabling it adds CloudWatch cost
  }
}

resource "aws_cloudwatch_log_group" "app" {
  #checkov:skip=CKV_AWS_158:Default log encryption is enough; a KMS key adds cost
  #checkov:skip=CKV_AWS_338:7 days of logs is enough for a demo
  name              = "/ecs/${var.project}"
  retention_in_days = 7
}

locals {
  container_name = "${var.project}-backend"

  environment = {
    NODE_ENV       = "production"
    PORT           = tostring(var.container_port)
    ARCJET_ENV     = "production"
    CLIENT_URL     = "https://${var.domain_name}"
    STORAGE_DRIVER = "s3"
    UPLOADS_BUCKET = var.uploads_bucket
    AWS_REGION     = data.aws_region.current.region
    SERVE_FRONTEND = "true" # the image ships the React build
  }
}

resource "aws_ecs_task_definition" "app" {
  family                   = "${var.name_prefix}-backend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name      = local.container_name
    image     = "${var.image_repository_url}:${var.image_tag}"
    essential = true

    portMappings = [{
      containerPort = var.container_port
      protocol      = "tcp"
    }]

    environment = [for k, v in local.environment : { name = k, value = v }]
    secrets     = [for k, arn in var.secret_arns : { name = k, valueFrom = arn }]

    readonlyRootFilesystem = true # uploads go to S3, so the container needs no writable disk

    # Exec form: the distroless image has no shell
    healthCheck = {
      command     = ["CMD", "/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:${var.container_port}/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 30
    }

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = data.aws_region.current.region
        "awslogs-stream-prefix" = "app"
      }
    }
  }])
}

resource "aws_ecs_service" "app" {
  #checkov:skip=CKV_AWS_333:No NAT gateway (cost): the task needs a public IP; the task security group only allows the ALB in
  name            = "${var.name_prefix}-backend"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.app.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  # Wait for the app to boot before the load balancer starts judging its health
  health_check_grace_period_seconds = 60

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.subnet_ids
    security_groups  = [var.task_security_group_id]
    assign_public_ip = true # no NAT gateway: the task needs a public IP to reach Atlas, Upstash and Arcjet
  }

  load_balancer {
    target_group_arn = var.target_group_arn
    container_name   = local.container_name
    container_port   = var.container_port
  }

  # Auto scaling owns the task count after creation
  lifecycle {
    ignore_changes = [desired_count]
  }
}

# ---- auto scaling: 1 to 2 tasks, target 70% average CPU ----
resource "aws_appautoscaling_target" "app" {
  service_namespace  = "ecs"
  scalable_dimension = "ecs:service:DesiredCount"
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.app.name}"
  min_capacity       = var.min_tasks
  max_capacity       = var.max_tasks
}

resource "aws_appautoscaling_policy" "cpu" {
  name               = "${var.name_prefix}-cpu-target"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.app.service_namespace
  scalable_dimension = aws_appautoscaling_target.app.scalable_dimension
  resource_id        = aws_appautoscaling_target.app.resource_id

  target_tracking_scaling_policy_configuration {
    target_value       = 70
    scale_in_cooldown  = 300
    scale_out_cooldown = 60

    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}
