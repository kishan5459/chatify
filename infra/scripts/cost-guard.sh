#!/usr/bin/env bash
# Fail if the Terraform declares a resource type that bills while idle.
set -euo pipefail

cd "$(dirname "$0")/.."

FORBIDDEN='aws_nat_gateway|aws_eip|aws_eks_[a-z_]+|aws_db_[a-z_]+|aws_rds_[a-z_]+|aws_docdb_[a-z_]+|aws_elasticache_[a-z_]+|aws_wafv2_[a-z_]+|aws_opensearch[a-z_]*|aws_msk_[a-z_]+|aws_instance|aws_ebs_volume|aws_kms_key|aws_secretsmanager_secret|aws_route53_zone|aws_vpc_endpoint|aws_flow_log'

if grep -rEn --include='*.tf' "^resource \"(${FORBIDDEN})\"" . ; then
  echo "cost-guard: found a resource type that bills while idle (see above)" >&2
  exit 1
fi
echo "cost-guard: ok, no idle-billing resource types"
