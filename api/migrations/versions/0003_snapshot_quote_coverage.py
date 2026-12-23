"""Record missing quote coverage for new portfolio snapshots."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("portfolio_snapshots", sa.Column("unpriced_count", sa.Integer()))


def downgrade():
    op.drop_column("portfolio_snapshots", "unpriced_count")
