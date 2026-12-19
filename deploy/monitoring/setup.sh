#!/usr/bin/env bash
# Idempotent CloudWatch monitoring for the observe-backend EC2 instance.
# Usage: ALERT_EMAIL=you@example.com deploy/monitoring/setup.sh
# Creates: SNS topic + email subscription, IAM role/instance profile for the CloudWatch agent,
# the agent on the instance (memory, swap, disk), and the alarms. See DEPLOY.md.
set -euo pipefail

: "${ALERT_EMAIL:?set ALERT_EMAIL to the address that should receive alerts}"
REGION=us-east-1
INSTANCE_ID=i-0dafee2505403a083
HOST=ec2-user@100.61.205.86
KEY=~/.ssh/observe-ec2.pem
ROLE=observe-ec2-cloudwatch
HERE="$(cd "$(dirname "$0")" && pwd)"
export AWS_DEFAULT_REGION=$REGION

# 1. SNS topic + email subscription (the address must click the confirmation link AWS sends)
TOPIC_ARN=$(aws sns create-topic --name observe-alerts --query TopicArn --output text)
aws sns subscribe --topic-arn "$TOPIC_ARN" --protocol email --notification-endpoint "$ALERT_EMAIL" >/dev/null

# 2. IAM role so the agent on the instance may publish metrics
if ! aws iam get-role --role-name $ROLE >/dev/null 2>&1; then
  aws iam create-role --role-name $ROLE --assume-role-policy-document '{
    "Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $ROLE --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy
  aws iam create-instance-profile --instance-profile-name $ROLE >/dev/null
  aws iam add-role-to-instance-profile --instance-profile-name $ROLE --role-name $ROLE
  sleep 10   # IAM propagation
fi
if [ "$(aws ec2 describe-iam-instance-profile-associations --filters Name=instance-id,Values=$INSTANCE_ID Name=state,Values=associated --query 'length(IamInstanceProfileAssociations)' --output text)" = 0 ]; then
  aws ec2 associate-iam-instance-profile --instance-id $INSTANCE_ID --iam-instance-profile Name=$ROLE >/dev/null
fi

# 3. Agent on the instance
scp -i $KEY -o StrictHostKeyChecking=accept-new "$HERE/cloudwatch-agent.json" $HOST:/tmp/cloudwatch-agent.json
ssh -i $KEY $HOST 'sudo dnf install -y amazon-cloudwatch-agent >/dev/null &&
  sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c file:/tmp/cloudwatch-agent.json'

# 4. Alarms. Every alarm notifies on ALARM and on recovery.
alarm() { # name metric namespace stat op threshold periods period [extra dimension args] [missing]
  local name=$1 metric=$2 ns=$3 stat=$4 op=$5 thr=$6 n=$7 per=$8 dims=$9 missing=${10:-notBreaching}
  aws cloudwatch put-metric-alarm --alarm-name "observe-$name" --namespace "$ns" --metric-name "$metric" \
    --dimensions $dims --statistic "$stat" --comparison-operator "$op" --threshold "$thr" \
    --evaluation-periods "$n" --datapoints-to-alarm "$n" --period "$per" --treat-missing-data "$missing" \
    --alarm-actions "$TOPIC_ARN" --ok-actions "$TOPIC_ARN"
}
EC2="Name=InstanceId,Value=$INSTANCE_ID"
alarm cpu-high           CPUUtilization       AWS/EC2        Average GreaterThanThreshold 80 3 300 "$EC2"
alarm cpu-credits-low    CPUCreditBalance     AWS/EC2        Minimum LessThanThreshold    30 1 300 "$EC2"
alarm status-check       StatusCheckFailed    AWS/EC2        Maximum GreaterThanThreshold 0  2 60  "$EC2" breaching
alarm memory-high        mem_used_percent     Observe/EC2    Average GreaterThanThreshold 85 5 60  "$EC2" breaching
alarm swap-high          swap_used_percent    Observe/EC2    Average GreaterThanThreshold 50 5 60  "$EC2" breaching
alarm disk-high          disk_used_percent    Observe/EC2    Average GreaterThanThreshold 80 1 300 "$EC2 Name=path,Value=/ Name=device,Value=nvme0n1p1 Name=fstype,Value=xfs" breaching
echo "Done. Confirm the subscription email sent to $ALERT_EMAIL, or alerts will not arrive."
