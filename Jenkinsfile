pipeline {
    agent any

    environment {
        REGISTRY = "autoheal"
        BACKEND_IMAGE = "${REGISTRY}/backend:${BUILD_NUMBER}"
        FRONTEND_IMAGE = "${REGISTRY}/frontend:${BUILD_NUMBER}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Backend Lint & Pytest') {
            steps {
                dir('backend') {
                    sh '''
                        python3 -m venv .venv
                        . .venv/bin/activate
                        pip install -r requirements.txt
                        pytest -v
                    '''
                }
            }
        }

        stage('Frontend Typecheck & Build') {
            steps {
                dir('frontend') {
                    sh '''
                        npm ci
                        npm run lint
                        npm run build
                    '''
                }
            }
        }

        stage('Build Docker Images') {
            steps {
                sh """
                    docker build -f infrastructure/docker/backend.Dockerfile -t ${BACKEND_IMAGE} .
                    docker build -f infrastructure/docker/frontend.Dockerfile -t ${FRONTEND_IMAGE} .
                """
            }
        }

        stage('Deploy to Kubernetes') {
            when {
                branch 'main'
            }
            steps {
                sh '''
                    kubectl apply -f infrastructure/kubernetes/deployment.yaml
                    kubectl -n autoheal-prod rollout status deployment/autoheal-api --timeout=120s
                    kubectl -n autoheal-prod rollout status deployment/autoheal-web --timeout=120s
                '''
            }
        }
    }

    post {
        success {
            echo "AutoHeal pipeline #${BUILD_NUMBER} completed successfully."
        }
        failure {
            echo "AutoHeal pipeline #${BUILD_NUMBER} failed."
        }
    }
}
