package com.de.governance.brd;

import com.de.governance.brd.config.BrdCanonicalProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.cache.annotation.EnableCaching;

@EnableCaching
@SpringBootApplication
@EnableConfigurationProperties(BrdCanonicalProperties.class)
public class BrdCanonicalApplication {

  public static void main(String[] args) {
    SpringApplication.run(BrdCanonicalApplication.class, args);
  }
}
