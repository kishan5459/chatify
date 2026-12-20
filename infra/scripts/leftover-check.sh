#!/usr/bin/env bash
# Read-only scan for leftover chatify resources and anything that bills while idle.
#
#   infra/scripts/leftover-check.sh                 scan ap-south-1 and us-east-1
#   infra/scripts/leftover-check.sh us-east-1       scan the given regions
#   infra/scripts/leftover-check.sh all             scan every region enabled for the account
#
# "!!" = something exists (check it)   "??" = could not check (do not assume clean)
set -uo pipefail

regions=("$@")
[ ${#regions[@]} -eq 0 ] && regions=(ap-south-1 us-east-1)
if [ "${regions[0]}" = "all" ]; then
  mapfile -t regions < <(aws ec2 describe-regions --query 'Regions[].RegionName' --output text | tr '\t' '\n')
fi

found=0
unknown=0

# check "label" aws ...   (the --output flag is added here)
check() {
  local label=$1 out
  shift
  if ! out=$("$@" --output text 2>&1); then
    echo "  ?? ${label}: could not check ($(echo "$out" | head -1 | cut -c1-90))"
    unknown=1
    return
  fi
  out=${out//None/}
  if [ -n "${out//[[:space:]]/}" ]; then
    echo "  !! ${label}: ${out}"
    found=1
  fi
}

for region in "${regions[@]}"; do
  echo "== ${region}"
  export AWS_DEFAULT_REGION="$region"
  check "ECS clusters"           aws ecs list-clusters --query 'clusterArns'
  check "load balancers"         aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName'
  check "target groups"          aws elbv2 describe-target-groups --query 'TargetGroups[].TargetGroupName'
  check "EC2 instances"          aws ec2 describe-instances --filters Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId'
  check "EBS volumes"            aws ec2 describe-volumes --query 'Volumes[].VolumeId'
  check "Elastic IPs"            aws ec2 describe-addresses --query 'Addresses[].PublicIp'
  check "NAT gateways"           aws ec2 describe-nat-gateways --filter Name=state,Values=pending,available --query 'NatGateways[].NatGatewayId'
  check "non-default VPCs"       aws ec2 describe-vpcs --filters Name=isDefault,Values=false --query 'Vpcs[].VpcId'
  check "ECR repositories"       aws ecr describe-repositories --query 'repositories[].repositoryName'
  check "ECS log groups"         aws logs describe-log-groups --log-group-name-prefix /ecs/ --query 'logGroups[].logGroupName'
  check "SNS topics"             aws sns list-topics --query 'Topics[].TopicArn'
  check "RDS instances"          aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'
  check "ElastiCache clusters"   aws elasticache describe-cache-clusters --query 'CacheClusters[].CacheClusterId'
  check "EKS clusters"           aws eks list-clusters --query 'clusters'
  check "SSM parameters (/chatify)" aws ssm describe-parameters --parameter-filters Key=Name,Option=BeginsWith,Values=/chatify --query 'Parameters[].Name'
done

echo "== global"
check "CloudFront distributions" aws cloudfront list-distributions --query 'DistributionList.Items[].Id'
check "S3 buckets (the tfstate bucket is expected and ignored)" aws s3api list-buckets --query "Buckets[?!starts_with(Name,'chatify-tfstate-')].Name"
check "IAM roles (chatify-prod)" aws iam list-roles --query "Roles[?starts_with(RoleName,'chatify-prod')].RoleName"
check "GitHub OIDC provider"     aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn'

echo
if [ "$found" -eq 0 ] && [ "$unknown" -eq 0 ]; then
  echo "CLEAN: nothing left in: ${regions[*]}"
  exit 0
fi
[ "$found" -ne 0 ] && echo "Found resources above: delete them, or make sure they are meant to stay."
[ "$unknown" -ne 0 ] && echo "Some checks could not run: fix the permission or region and run again."
exit 1
