"""add request reminded_at

Revision ID: c8d4e1a63b20
Revises: b7e2a4c91d08
Create Date: 2026-11-30 01:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c8d4e1a63b20"
down_revision: Union[str, Sequence[str], None] = "b7e2a4c91d08"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "requests",
        sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("requests", "reminded_at")
