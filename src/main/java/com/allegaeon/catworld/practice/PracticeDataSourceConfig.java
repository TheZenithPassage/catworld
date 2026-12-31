package com.allegaeon.catworld.practice;

import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.AbstractDataSource;
import org.springframework.scheduling.annotation.EnableScheduling;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
class PracticeDataSourceConfig {
    @Bean
    static BeanPostProcessor practiceDataSourceRouting() {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessAfterInitialization(Object bean, String beanName) {
                if (!"dataSource".equals(beanName) || !(bean instanceof DataSource ordinary)) {
                    return bean;
                }
                return new AbstractDataSource() {
                    @Override
                    public Connection getConnection() throws SQLException {
                        return PracticeContext.dataSourceOr(ordinary).getConnection();
                    }

                    @Override
                    public Connection getConnection(String username, String password) throws SQLException {
                        return PracticeContext.dataSourceOr(ordinary).getConnection(username, password);
                    }
                };
            }
        };
    }
}
