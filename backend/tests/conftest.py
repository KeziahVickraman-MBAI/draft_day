import sys
from pathlib import Path

# make `import app` work whether pytest runs from the project root or from backend/
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
